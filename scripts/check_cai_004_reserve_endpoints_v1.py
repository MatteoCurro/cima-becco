#!/usr/bin/env python3
"""Read-only local reserve audit; do not infer openness from OSM or a name."""
import argparse,collections,concurrent.futures,gzip,hashlib,json,math
from pathlib import Path
from urllib.request import urlopen
pa=argparse.ArgumentParser(description=__doc__)
pa.add_argument('input',type=Path)
pa.add_argument('part_manifest',type=Path)
a=pa.parse_args()
p=a.input
def read(f):return json.loads(f.read_bytes())
def distance(q,r):
    x,y=map(math.radians,q[:2]);u,v=map(math.radians,r[:2])
    t=math.sin((y-v)*.5)**2+math.cos(y)*math.cos(v)*math.sin((x-u)*.5)**2
    return 12742017*math.asin(math.sqrt(min(1,t)))
manifest=read(p/'live.json')
target=next(q for q in read(a.part_manifest)['batches'] if q['id']=='004')
staged={}
for j,part in enumerate(target['parts'],1):
    b=(p/'parts'/f'{j:02d}.gz').read_bytes()
    assert hashlib.sha256(b).hexdigest()==part['sha256']
    staged.update((r['slug'],r) for r in json.loads(gzip.decompress(b)))
assert len(staged)==400
notes=read(p/'prior.json')
base={r['osmId']:r for r in notes['rows'] if r['osmId'] in notes['shortlistGeometryOnly'] and r['osmId']!=12207735}
official={
  7363757:dict(startNode=906889961,endNode=937161625,url='https://www.lifeimagine.eu/wp-content/uploads/2023/05/A7_D-3-Libro-bianco-sul-turismo-nelle-aree-Natura-2000-in-Umbria.pdf#page=91',finding='Exact OSM identity linked by regional project; starts on service road at site, verify public access through site'),
  7587722:dict(startNode=8423724316,endNode=2104845145,url='https://www.regione.liguria.it/components/com_publiccompetitions/includes/download.php?id=44772%3Aall-a-elenco-percorsi-dgr-1153-2014.pdf#page=1',finding='Named ends and REL code; start exact node on public pedestrian square, regional use-public evidence historical'),
  14737023:dict(startNode=3993614921,endNode=309142207,finding='Start connected to track; no corroborated public approach for this alignment'),
  17913385:dict(startNode=9452149775,endNode=3902661027,url='https://www.regione.basilicata.it/wp-content/uploads/giunta/docs/DOCUMENT_FILE_2981204.pdf#page=2',finding='Two town road endpoints; historic route 5.7 km under different code vs 4.27 km, verify source variant'),
  21167134:dict(startNode=1360575606,endNode=5943395926,url='https://lnx.cainapoli.it/wordpress/wp-content/uploads/2023/01/Gole-della-Melfa-Monte-Cairo.pdf#page=39',finding='Road node exists but reference T2 covers a different itinerary; endpoint altitude across sources disagrees')
}
official.update({7545357: {'startNode': 2463149107, 'endNode': 2382137979, 'url': 'https://caifoligno.it/wp-content/uploads/2020/09/Adotta_un_sentiero-Elenco_Sentieri.pdf#page=1', 'finding': 'CAI section verifies both terminals, code and 5.33 km (material difference 21 m).'}, 12296368: {'startNode': 8394637003, 'endNode': 2122846889, 'url': 'https://cailazio.org/wp-content/uploads/2019/06/Riepilogo-generale-pubblicazione-AREE.pdf#page=26', 'finding': 'CAI Lazio identifies Porta Romana and Piano Forno; 14.0 km vs 13.95 km.'}, 13315077: {'startNode': 8712581017, 'endNode': 4882958407, 'url': 'https://cailazio.org/wp-content/uploads/2019/06/Riepilogo-generale-pubblicazione-AREE.pdf#page=32', 'finding': 'Historical CAI Lazio 563 ends at Forca Travella, candidate at Saracinesco; hold for scope. Node orientation follows place names rather than way ordering.'}, 13847508: {'startNode': 1741802361, 'endNode': 3847354597, 'url': 'https://organizzazione.cai.it/sez-monterotondo/il-territorio/i-sentieri/via-francigena-di-s-francesco/', 'finding': 'CAI identifies town pair and Via di Francesco context; check near-duplicate stage and discrepancy 13.0 vs 12.15 km.'}})
edits={}
for i,r in base.items():
    raw=(p/'relations'/f'{i}.json').read_bytes()
    elems=json.loads(raw)['elements']
    nd={x['id']:x for x in elems if x['type']=='node'}
    refs={x['id']:x for x in elems if x['type']=='way'}
    rel=next(q for q in elems if q['type']=='relation' and q['id']==i)
    deg=collections.Counter()
    for m in rel['members']:
        if m['type']=='way':
            way=refs[m['ref']]
            for x,y in zip(way['nodes'],way['nodes'][1:]):deg.update((x,y))
    ends={q for q,d in deg.items() if d==1}
    v=official[i]; n=v['startNode']; end=v['endNode']
    assert ends=={n,end}==set(r['osmEndNodes'])
    assert hashlib.sha256(raw).hexdigest()==r['osmSha256']
    xy=[(nd[q]['lon'],nd[q]['lat']) for q in (n,end)]
    selected=set()
    for lon,lat in xy:
        for t in manifest['tiles']:
            y,x,u,vv=t['bbox']
            if x-.008<=lon<=vv+.008 and y-.008<=lat<=u+.008:selected.update(t['files'])
    edits[i]=(r,v,xy,selected)
def read_shard(path):
    with urlopen('https://www.cimabecco.it/data/'+path,timeout=12) as res:
        assert res.status==200
        return path,json.load(res)['routes']
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    datasets=dict(pool.map(read_shard,sorted(set().union(*(row[3] for row in edits.values())))))
result=[]
for i,(r,v,xy,files) in edits.items():
    live={z['slug']:z for f in files for z in datasets[f] if z['slug'] in manifest['lookup']}
    found=[]
    for group,data in (('live',live),('draft',staged)):
        for slug,z in data.items():
            c=z.get('coordinates')
            if not c or len(c)<2 or not .87*r['distanceM']<=z.get('distanceM',0)<=1.15*r['distanceM']:continue
            delta=min(max(distance(c[0],xy[0]),distance(c[-1],xy[1])),max(distance(c[-1],xy[0]),distance(c[0],xy[1])))
            if delta<=110:found.append(dict(group=group,slug=slug,deltaM=round(delta,1)))
    ways={}
    for role,node in (('start',v['startNode']),('end',v['endNode'])):
        fs=read(p/'ways'/f'{node}.json')['elements']
        ways[role]=[dict(id=q['id'],highway=t.get('highway'),name=t.get('name'),foot=t.get('foot'),access=t.get('access'),accessConditional=t.get('access:conditional'),footConditional=t.get('foot:conditional')) for q in fs if (t:=q.get('tags',{})).get('highway')]
    result.append(dict(osmId=i,ref=r['ref'],start=r['start'],end=r['end'],distanceM=r['distanceM'],evidence=v,
        nearbyLive=len(live),comparedDraft=len(staged),exactLiveId=f'osm-hiking-{i}' in manifest['lookup'],
        nearDuplicates=found,sharedNodeWays=ways))
print(json.dumps(dict(scope='reserve metadata and topology; no approval/opening',rows=result),ensure_ascii=False,indent=2))
