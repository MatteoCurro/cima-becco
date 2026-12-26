#!/usr/bin/env python3
"""Read-only spatial crosswalk: overlap is evidence, never automatic identity or licence clearance."""
import argparse, collections, gzip, hashlib, json, math, pathlib, sqlite3
from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import LineString, MultiLineString, Point
from shapely.ops import transform
from geometry_gate_c2c import audit
from plan_c2c_canonical_import import classify

TO_METRIC=Transformer.from_crs(4326,3035,always_xy=True).transform
C2C_METRIC=Transformer.from_crs(3857,3035,always_xy=True).transform
BUFFER_M=35

def line(parts,projection):
    if not parts or any(len(p)<2 for p in parts):raise ValueError('missing/short line')
    ls=[]
    for part in parts:
        if any(len(p)<2 or not all(isinstance(x,(int,float)) and math.isfinite(x) for x in p[:2]) for p in part):raise ValueError('bad coordinates')
        g=transform(projection,LineString([p[:2] for p in part]))
        if not g.is_valid or not math.isfinite(g.length) or g.length<=0:raise ValueError('invalid line')
        ls.append(g)
    return ls[0] if len(ls)==1 else MultiLineString(ls)

def network(repo):
    files=sorted((repo/'public/data/routes-tiles').glob('*.json'))
    files+=sorted((repo/'data/osm2cai').glob('new-routes-bulk-*-part-*.json.gz'))
    files+= [p for p in (repo/'public/data/routes.json', repo/'data/osm2cai/new-routes-v1.json',repo/'data/osm2cai/new-routes-v2.json.gz') if p.is_file()]
    records={}; conflicts=set(); invalid=0; duplicates=0
    for p in files:
        doc=json.loads(gzip.open(p,'rt').read() if p.suffix=='.gz' else p.read_text())
        rows=doc.get('routes',[]) if isinstance(doc,dict) else doc
        if not isinstance(rows,list):raise ValueError('unknown network format: '+str(p))
        for r in rows:
            slug=r.get('slug'); coords=r.get('coordinates')
            if not isinstance(slug,str) or not coords:invalid+=1;continue
            parts=r.get('segments') or [coords]
            sig=hashlib.sha256(json.dumps(parts,separators=(',',':')).encode()).hexdigest()
            if slug in records:
                duplicates+=1
                if records[slug][0]!=sig:conflicts.add(slug)
                continue
            try:
                if any(not (5<=q[0]<=19 and 35<=q[1]<=49) for part in parts for q in part):raise ValueError('coordinate range')
                g=line(parts,TO_METRIC)
            except (ValueError,TypeError,IndexError):invalid+=1;continue
            records[slug]=(sig,g,str(p.relative_to(repo)),r.get('activity'))
    for slug in conflicts:records.pop(slug,None)
    ids=sorted(records)
    return ids,[records[k][1] for k in ids],[records[k][3] for k in ids],{'source_files':len(files),'usable_unique':len(ids),'conflicting_slugs':len(conflicts),'duplicates':duplicates,'invalid':invalid}

def score(c,t):
    # Compare both directions; a tiny segment within a long itinerary is not an equivalent path.
    cfrac=c.intersection(t.buffer(BUFFER_M)).length/c.length
    tfrac=t.intersection(c.buffer(BUFFER_M)).length/t.length
    if isinstance(c,MultiLineString):cs,ce=c.geoms[0].coords[0],c.geoms[-1].coords[-1]
    else:cs,ce=c.coords[0],c.coords[-1]
    if isinstance(t,MultiLineString):ts,te=t.geoms[0].coords[0],t.geoms[-1].coords[-1]
    else:ts,te=t.coords[0],t.coords[-1]
    e=min(max(Point(cs).distance(Point(ts)),Point(ce).distance(Point(te))),max(Point(cs).distance(Point(te)),Point(ce).distance(Point(ts))))
    if cfrac>=.9 and tfrac>=.9 and e<=150:kind='possible_equivalent_review'
    elif max(cfrac,tfrac)>=.5 and min(c.intersection(t.buffer(BUFFER_M)).length,t.intersection(c.buffer(BUFFER_M)).length)>=100:kind='shared_segment_review'
    else:return None
    return {'relation_candidate':kind,'itinerary_coverage':round(min(1,cfrac),4),'trail_coverage':round(min(1,tfrac),4),'endpoint_difference_m':round(e,1)}

def run(db,repo,out):
    audit(db,out)
    ids,geoms,activities,stats=network(repo)
    if not ids:raise ValueError('no network geometries')
    tree=STRtree(geoms)
    audited=json.loads((out/'geometry-review.json').read_text())
    if len(audited)!=11419:raise ValueError('final route archive is incomplete')
    con=sqlite3.connect(db.resolve().as_uri()+'?mode=ro',uri=True)
    by_id={r['source_id']:r for r in audited}
    entries=[]; candidates=[]; geometries=[]; counts=collections.defaultdict(collections.Counter)
    for ident,raw,sha in con.execute("select id,payload_json,sha256 from detail where kind='routes' order by id"):
        r=by_id[ident]
        if hashlib.sha256(raw.encode()).hexdigest()!=sha or sha!=r['sha256']:raise ValueError('source changed')
        d=json.loads(raw); family=classify('routes',d)
        entry={'source_id':ident,'sha256':sha,'family':family,'scope':r['scope'],'activities':r['activities'],
               'geometry':r['geometry'],'publicationAllowed':False,'matches':[],'peers':[]}
        if family=='excluded_bike':entry['status']='excluded_bike'
        elif r['geometry']['gate']!='line_candidate':entry['status']='archive_missing_line' if r['geometry']['gate']=='missing_line' else 'geometry_review'
        elif r['review_group']!='geometry_candidate':entry['status']=r['review_group']
        else:entry['status']='crosswalk_pending'
        entries.append(entry)
        # Compare with all usable source peers (even a cross-border candidate).
        if family!='excluded_bike' and r['geometry']['gate']=='line_candidate':
            g=d['geometry']['geom_detail'];g=json.loads(g) if isinstance(g,str) else g
            c=line([g['coordinates']] if g['type']=='LineString' else g['coordinates'],C2C_METRIC)
            candidates.append(entry);geometries.append(c)
    if len(entries)!=11419 or len({e['source_id'] for e in entries})!=len(entries):raise ValueError('source inventory mismatch')
    peer_tree=STRtree(geometries)
    for i,(entry,c) in enumerate(zip(candidates,geometries)):
        if entry['status']!='crosswalk_pending':continue
        matches=[]
        for j in tree.query(c.buffer(BUFFER_M)):
            j=int(j);m=score(c,geoms[j])
            if m:matches.append({'trail_id':ids[j],'activity':activities[j],**m})
        matches.sort(key=lambda m:(m['relation_candidate']!='possible_equivalent_review',-min(m['itinerary_coverage'],m['trail_coverage']),m['trail_id']))
        peers=[]
        for j in peer_tree.query(c.buffer(BUFFER_M)):
            j=int(j)
            if j==i:continue
            m=score(c,geometries[j])
            if m and m['relation_candidate']=='possible_equivalent_review':
                peers.append({'source_id':candidates[j]['source_id'],'sha256':candidates[j]['sha256'],'family':candidates[j]['family'],**m})
        peers.sort(key=lambda m:(-min(m['itinerary_coverage'],m['trail_coverage']),m['source_id']))
        entry.update(matches=matches[:10],match_count=len(matches),peers=peers[:10],peer_count=len(peers))
        if peers:entry['status']='source_duplicate_review'
        elif matches:entry['status']=matches[0]['relation_candidate']
        else:entry['status']='no_strong_overlap_review'
    for e in entries:
        if e['status']=='crosswalk_pending':raise ValueError('unfinished crosswalk')
        counts[e['family']][e['status']]+=1
    manifest=json.dumps(entries,ensure_ascii=False,separators=(',',':'))+'\n'
    (out/'full-route-crosswalk.json').write_text(manifest)
    report={'schema':'cima-becco.full-route-crosswalk.v2','network':stats,'route_documents':len(entries),'line_candidates_including_territorial_review':len(candidates),
            'by_family':{k:dict(v) for k,v in sorted(counts.items())},
            'manifest_sha256':hashlib.sha256(manifest.encode()).hexdigest(),'publicationAllowed':False,
            'notes':['No missing or invalid line may create a navigable itinerary.','Exact overlap with source peers or OSM/CAI is review evidence, not identity.','Different activities remain separate; no strong overlap is not proof of no equivalence.','Tracked repository network is not complete proof of live CMS equivalence; DB hashes, title, rights and geometry gates must be rechecked before promotion.']}
    (out/'full-route-crosswalk-report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))

def self_test():
    from geometry_gate_c2c import geometry_check
    assert geometry_check({})['gate']=='missing_line'
    a=LineString([(0,0),(500,0),(1000,0)])
    assert score(a,LineString([(0,1),(1000,1)]))['relation_candidate']=='possible_equivalent_review'
    assert score(a,LineString([(100,1),(300,1)]))['relation_candidate']=='shared_segment_review'
    assert score(a,LineString([(0,100),(1000,100)])) is None
    assert score(a,LineString([(1000,1),(0,1)]))['relation_candidate']=='possible_equivalent_review'
    print('self-test OK')

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--self-test',action='store_true');p.add_argument('--db',type=pathlib.Path);p.add_argument('--repo',type=pathlib.Path,default=pathlib.Path('.'));p.add_argument('--out',type=pathlib.Path,default=pathlib.Path('build/c2c-crosswalk'));a=p.parse_args()
    if a.self_test:self_test()
    else:run(a.db,a.repo,a.out)
