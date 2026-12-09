#!/usr/bin/env python3
"""Offline geometry gate; no modification, synthetic paths or publication."""
import argparse, collections, hashlib, json, math, pathlib, re, sqlite3
from pyproj import Transformer, Geod

WGS=Transformer.from_crs(3857,4326,always_xy=True)
GEOD=Geod(ellps='WGS84')
BIKE=re.compile(r'\b(mtb|vtt|mountain\s*bik\w*|bici|vélo|velo|e-bike|bike)\b',re.I)
ITALY={'italy_geometry','italy_reference_point'}

def geometry_check(doc):
    g=(doc.get('geometry') or {}).get('geom_detail')
    if not g:return {'gate':'missing_line'}
    try:
        g=json.loads(g) if isinstance(g,str) else g
        typ=g['type']; coords=g['coordinates']
        if typ not in ('LineString','MultiLineString'):return {'gate':'missing_line'}
        parts=[coords] if typ=='LineString' else coords
        if not parts or any(len(p)<2 for p in parts):return {'gate':'invalid_line'}
        lengths=[]; jumps=[]; endpoints=[]; points=0; z=0
        for part in parts:
            if any(not isinstance(p,(list,tuple)) or len(p)<2 or not all(isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) for v in p[:2]) for p in part):return {'gate':'invalid_line'}
            x,y=zip(*(p[:2] for p in part)); lon,lat=WGS.transform(x,y)
            if any(not (5<=a<=19 and 35<=b<=49) for a,b in zip(lon,lat)):return {'gate':'outside_or_crs_review'}
            _,_,dist=GEOD.inv(lon[:-1],lat[:-1],lon[1:],lat[1:]); lengths.extend(dist);jumps.append(max(dist));endpoints.append(((lon[0],lat[0]),(lon[-1],lat[-1])));points+=len(part)
            z+=sum(len(p)>=3 and isinstance(p[2],(int,float)) and math.isfinite(p[2]) and p[2]!=0 for p in part)
        total=sum(lengths)
        if not math.isfinite(total) or total<=0:return {'gate':'invalid_line'}
        gaps=[GEOD.inv(*a[1],*b[0])[2] for a,b in zip(endpoints,endpoints[1:])]
        maxgap=max(gaps,default=0); maxjump=max(jumps)
        gate='segment_gap_review' if maxgap>50 else 'sparse_line_review' if maxjump>500 else 'line_candidate'
        return {'gate':gate,'parts':len(parts),'points':points,'length_m':round(total,1),'max_gap_m':round(maxgap,1),'max_step_m':round(maxjump,1),'nonzero_z_points':z,'start':endpoints[0][0],'end':endpoints[-1][1]}
    except (ValueError,TypeError,KeyError,IndexError,OverflowError):return {'gate':'invalid_line'}

def audit(db,out):
    out.mkdir(parents=True,exist_ok=True)
    con=sqlite3.connect(db.resolve().as_uri()+'?mode=ro',uri=True)
    if con.execute('PRAGMA quick_check').fetchone()[0]!='ok':raise ValueError('invalid SQLite')
    counts=collections.Counter(); by_act=collections.defaultdict(collections.Counter); groups=collections.Counter(); rows=[]
    for ident,version,scope,raw,sha in con.execute("select id,version,scope,payload_json,sha256 from detail where kind='routes'"):
        if hashlib.sha256(raw.encode()).hexdigest()!=sha:raise ValueError(f'hash mismatch {ident}')
        d=json.loads(raw); acts=set(d.get('activities') or []); geom=geometry_check(d); g=geom['gate']; counts[g]+=1
        for a in acts:by_act[a][g]+=1
        titles=[' '.join(str(l.get(k) or '') for k in ('title_prefix','title')) for l in d.get('locales',[])]
        bike='mountain_biking' in acts or any(BIKE.search(t) for t in titles)
        eligible=g=='line_candidate' and scope in ITALY and not bike
        group='geometry_review' if g!='line_candidate' else 'territory_review' if scope not in ITALY else 'activity_review' if bike else 'geometry_candidate'
        groups[group]+=1
        if 'hiking' in acts and eligible:groups['hiking_geometry_candidates']+=1
        if acts=={'hiking'} and eligible:groups['pure_hiking_geometry_candidates']+=1
        rows.append({'source_id':ident,'source_version':version,'sha256':sha,'scope':scope,'activities':sorted(acts),'geometry':geom,'review_group':group,'publicationAllowed':False})
    report={'total':sum(counts.values()),'geometry_gate':dict(counts),'by_activity':{k:dict(v) for k,v in sorted(by_act.items())},'review_groups':dict(groups),'publicationAllowed':False,'thresholds':{'max_ordered_segment_gap_m':50,'max_sample_step_m':500},'notes':['line_candidate is an initial geometry screen, not proof of completeness or real-world passability','No synthetic connections. All missing geometries remain archive only.','Point waypoints are not itinerary records.']}
    (out/'geometry-report.json').write_text(json.dumps(report,indent=2)+'\n'); (out/'geometry-review.json').write_text(json.dumps(rows,ensure_ascii=False)+'\n');print(json.dumps(report,indent=2))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('db',type=pathlib.Path);p.add_argument('out',type=pathlib.Path);a=p.parse_args();audit(a.db,a.out)
