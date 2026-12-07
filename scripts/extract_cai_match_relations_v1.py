"""Read the pinned public OSM snapshot without storing unrelated nodes or user metadata."""
import gzip
import json
from pathlib import Path
import sys
import osmium

selection, pbf, output = map(Path, sys.argv[1:])
with gzip.open(selection, 'rt') as f:
    wanted = {r['osm'] for r in json.load(f)['rows']}
assert wanted and len(wanted) <= 12000 and all(type(i) is int and i > 0 for i in wanted)
relations, ways, nodes = {}, {}, {}
ways_needed, nodes_needed = set(), set()

def capture_relation(r):
    members = [dict(type={'r':'relation','w':'way','n':'node'}[m.type],
                    ref=m.ref, role=m.role) for m in r.members]
    relations[r.id] = dict(type='relation', id=r.id, version=r.version,
                           tags={k:r.tags.get(k) for k in ('type','route')}, members=members)
    ways_needed.update(m['ref'] for m in members if m['type']=='way')

def capture_way(w):
    refs = [n.ref for n in w.nodes]
    ways[w.id] = dict(type='way', id=w.id, nodes=refs)
    nodes_needed.update(refs)

def capture_node(n):
    if n.location.valid():
        nodes[n.id] = dict(type='node', id=n.id, lon=n.location.lon, lat=n.location.lat)

def read(kind, keys, visit):
    if keys:
        for obj in osmium.FileProcessor(str(pbf),kind).with_filter(osmium.filter.IdFilter(keys)):
            visit(obj)

read(osmium.osm.RELATION,wanted,capture_relation)
read(osmium.osm.WAY,ways_needed,capture_way)
read(osmium.osm.NODE,nodes_needed,capture_node)
incomplete = 0
with gzip.open(output,'wt',encoding='utf-8',compresslevel=5) as f:
    for relation in relations.values():
        members = [m['ref'] for m in relation['members'] if m['type']=='way']
        if not members or any(i not in ways for i in members):
            incomplete += 1
            continue
        ww = [ways[i] for i in members]
        refs = {i for w in ww for i in w['nodes']}
        if any(i not in nodes for i in refs):
            incomplete += 1
            continue
        elements = [relation,*ww,*(nodes[i] for i in sorted(refs))]
        f.write(json.dumps(dict(id=relation['id'],elements=elements),separators=(',',':'))+'\n')
print(json.dumps(dict(requested=len(wanted),found=len(relations),incomplete=incomplete,exported=len(relations)-incomplete)))
