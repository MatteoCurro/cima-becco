#!/usr/bin/env python3
"""Read-only spatial crosswalk: overlap is evidence, never automatic identity or licence clearance."""
import argparse, collections, gzip, hashlib, json, math, pathlib, sqlite3
from pyproj import Transformer
from shapely import STRtree
from shapely.geometry import LineString, MultiLineString, Point
from shapely.ops import transform
from geometry_gate_c2c import audit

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
    records={}; conflicts=set(); invalid=0; duplicates=0
    for p in files:
        doc=json.loads(gzip.open(p,'rt').read() if p.suffix=='.gz' else p.read_text())
        rows=doc.get('routes',[]) if isinstance(doc,dict) else doc
        if not isinstance(rows,list):raise ValueError('unknown network format: '+str(p))
        for r in rows:
            slug=r.get('slug'); coords=r.get('coordinates')
            if not isinstance(slug,str) or not coords:invalid+=1;continue
            sig=hashlib.sha256(json.dumps(coords,separators=(',',':')).encode()).hexdigest()
            if slug in records:
                duplicates+=1
                if records[slug][0]!=sig:conflicts.add(slug)
                continue
            try:
                if any(not (5<=q[0]<=19 and 35<=q[1]<=49) for q in coords):raise ValueError('coordinate range')
                g=line([coords],TO_METRIC)
            except (ValueError,TypeError,IndexError):invalid+=1;continue
            records[slug]=(sig,g,str(p.relative_to(repo)))
    for slug in conflicts:records.pop(slug,None)
    ids=sorted(records)
    return ids,[records[k][1] for k in ids],{'source_files':len(files),'usable_unique':len(ids),'conflicting_slugs':len(conflicts),'duplicates':duplicates,'invalid':invalid}

def score(c,t):
    # Compare both directions; a tiny segment within a long itinerary is not an equivalent path.
    cfrac=c.intersection(t.buffer(BUFFER_M)).length/c.length
    tfrac=t.intersection(c.buffer(BUFFER_M)).length/t.length
    if isinstance(c,MultiLineString):cs,ce=c.geoms[0].coords[0],c.geoms[-1].coords[-1]
    else:cs,ce=c.coords[0],c.coords[-1]
    ts,te=t.coords[0],t.coords[-1]
    e=min(max(Point(cs).distance(Point(ts)),Point(ce).distance(Point(te))),max(Point(cs).distance(Point(te)),Point(ce).distance(Point(ts))))
    if cfrac>=.9 and tfrac>=.9 and e<=150:kind='possible_equivalent_review'
    elif max(cfrac,tfrac)>=.5 and min(c.intersection(t.buffer(BUFFER_M)).length,t.intersection(c.buffer(BUFFER_M)).length)>=100:kind='shared_segment_review'
    else:return None
    return {'relation_candidate':kind,'itinerary_coverage':round(min(1,cfrac),4),'trail_coverage':round(min(1,tfrac),4),'endpoint_difference_m':round(e,1)}

def run(db,repo,out):
    audit(db,out)
    ids,geoms,stats=network(repo)
    if not ids:raise ValueError('no network geometries')
    tree=STRtree(geoms)
    rows=json.loads((out/'geometry-review.json').read_text())
    con=sqlite3.connect(db.resolve().as_uri()+'?mode=ro',uri=True)
    counts=collections.Counter(); results=[]
    for r in rows:
        if r['review_group']!='geometry_candidate':continue
        raw=con.execute("select payload_json from detail where kind='routes' and id=?",(r['source_id'],)).fetchone()[0]
        if hashlib.sha256(raw.encode()).hexdigest()!=r['sha256']:raise ValueError('source changed')
        d=json.loads(raw);g=d['geometry']['geom_detail'];g=json.loads(g) if isinstance(g,str) else g
        c=line([g['coordinates']] if g['type']=='LineString' else g['coordinates'],C2C_METRIC)
        matches=[]
        for i in tree.query(c.buffer(BUFFER_M)):
            i=int(i);m=score(c,geoms[i])
            if m:matches.append({'trail_id':ids[i],**m})
        matches.sort(key=lambda m:(m['relation_candidate']!='possible_equivalent_review',-min(m['itinerary_coverage'],m['trail_coverage']),m['trail_id']))
        label=matches[0]['relation_candidate'] if matches else 'no_strong_overlap_review'
        counts[label]+=1
        results.append({'source_id':r['source_id'],'sha256':r['sha256'],'status':label,'matches':matches[:10],'match_count':len(matches),'publicationAllowed':False,'reconciliationStatus':'held'})
    (out/'crosswalk.json').write_text(json.dumps(results,indent=2)+'\n')
    report={'schema':'cima-becco.geometry-crosswalk.v1','network':stats,'route_candidates':len(results),'counts':dict(counts),'publicationAllowed':False,'notes':['Comparison uses tracked repo snapshot, not verified live DB parity.','35m buffer/90% overlap/150m endpoints are review thresholds, not identity or route completeness.','No geometries are modified or constructed.','No overlap is not proof of new content.']}
    (out/'crosswalk-report.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report,indent=2))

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
