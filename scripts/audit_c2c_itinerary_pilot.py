#!/usr/bin/env python3
"""Read-only C2C G0 quality audit and deterministic review pilot. No publishing or network."""
import argparse, collections, hashlib, json, pathlib, re, sqlite3

BIKE = re.compile(r'\b(mtb|vtt|mountain\s*bik\w*|bici|vélo|velo|e-bike|bike)\b', re.I)

def audit(db, out):
    out.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(db.resolve().as_uri()+'?mode=ro', uri=True)
    if con.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
        raise ValueError('SQLite integrity check failed')
    totals=collections.Counter(); activities=collections.Counter(); licences=collections.Counter(); groups=collections.Counter(); buckets=collections.defaultdict(list); hiking=collections.Counter()
    for kind, ident, version, scope, raw, sha in con.execute('SELECT kind,id,version,scope,payload_json,sha256 FROM detail'):
        if hashlib.sha256(raw.encode()).hexdigest()!=sha:
            raise ValueError(f'Invalid hash: {kind}:{ident}')
        doc=json.loads(raw)
        if doc.get('document_id')!=ident:
            raise ValueError(f'Invalid identity: {kind}:{ident}')
        totals[kind]+=1
        license=doc.get('license') or {}; licences[str(license.get('id') or 'unknown')]+=1
        acts=set(doc.get('activities') or []); activities.update(acts)
        italy=scope in ('italy_geometry','italy_reference_point')
        locales=doc.get('locales') or []
        titles=[' '.join(str(l.get(k) or '') for k in ('title_prefix','title')).strip() for l in locales]
        bike=any(BIKE.search(t) for t in titles) or 'mountain_biking' in acts
        geom=(doc.get('geometry') or {}).get('geom_detail')
        geom=json.loads(geom) if isinstance(geom,str) else geom
        line=isinstance(geom,dict) and geom.get('type') in ('LineString','MultiLineString') and bool(geom.get('coordinates'))
        desc=any(bool(l.get('description')) for l in locales)
        gain=isinstance(doc.get('height_diff_up'),(int,float)) and doc['height_diff_up']>0
        difficulty=bool(doc.get('hiking_rating'))
        minimum=line and desc and gain and difficulty
        if kind=='routes' and 'hiking' in acts:
            hiking['all']+=1; hiking['line']+=line; hiking['description']+=desc
            if italy and acts=={'hiking'}:
                hiking['pure_italy']+=1; hiking['pure_italy_minimum']+=minimum; hiking['pure_italy_bike_title']+=bike
                hiking['pure_italy_minimum_bike_title']+=minimum and bike
        if not italy: bucket='border_review'
        elif kind=='waypoints': bucket='waypoint_'+str(doc.get('waypoint_type'))
        elif bike: bucket='activity_conflict'
        elif acts=={'hiking'}: bucket='hiking_minimum' if minimum else 'hiking_incomplete'
        elif 'hiking' in acts: bucket='multiactivity_hiking'
        elif 'via_ferrata' in acts: bucket='via_ferrata'
        elif 'rock_climbing' in acts: bucket='rock_climbing'
        elif 'mountain_climbing' in acts or 'snow_ice_mixed' in acts or 'ice_climbing' in acts: bucket='alpinism'
        elif 'skitouring' in acts or 'snowshoeing' in acts: bucket='winter'
        else: bucket='other_review'
        groups[bucket]+=1
        row={'kind':kind,'id':ident,'version':version,'scope':scope,'sha256':sha,'bucket':bucket,'publicationAllowed':False,'reconciliationStatus':'held'}
        rank=hashlib.sha256(f'cima-becco-pilot-v1:{kind}:{ident}'.encode()).hexdigest()
        buckets[bucket].append((rank,row))
    quotas={'hiking_minimum':90,'hiking_incomplete':35,'multiactivity_hiking':20,'activity_conflict':10,'border_review':10,'via_ferrata':10,'rock_climbing':15,'alpinism':15,'winter':10,'waypoint_summit':10,'waypoint_hut':10,'waypoint_access':5,'waypoint_climbing_outdoor':5,'waypoint_pass':5}
    pilot=[]
    for k,n in quotas.items():
        pilot.extend(row for _,row in sorted(buckets[k], key=lambda x:x[0])[:n])
    report={'schema':'cima-becco.c2c-pilot-audit.v1','publicationAllowed':False,'documents':dict(totals),'activities':dict(activities),'license_ids':dict(licences),'hiking':dict(hiking),'review_groups':dict(groups),'pilot_size':len(pilot),'pilot_groups':dict(collections.Counter(r['bucket'] for r in pilot)),'integrity':'ok','notes':['Minimum means fields present, not validated route or licence.','Bike titles are a review signal; never delete the record.','Geometry line type is not proof of continuous or complete route.','No automatic crosswalk or publication.']}
    (out/'audit.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    (out/'pilot.json').write_text(json.dumps(pilot,indent=2,ensure_ascii=False)+'\n')
    print(json.dumps(report,indent=2,ensure_ascii=False))

if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('db',type=pathlib.Path); parser.add_argument('out',type=pathlib.Path); args=parser.parse_args(); audit(args.db,args.out)
