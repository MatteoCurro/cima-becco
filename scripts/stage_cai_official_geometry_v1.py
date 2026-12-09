"""Read the validated INFOMONT geometry as the record of authority.

OSM geometry agreement is not a veto. Retain every original XY edge and
reject ambiguous or disconnected exports instead of creating connectors.
"""
import collections, gzip, json, math, re, sys

def orient(parts):
    if not parts:return None
    arcs=set(); adj=collections.defaultdict(list); height={}
    def point(p):
        return tuple(p[:2])
    for part in parts:
        if len(part)<2:return None
        for p in part:
            if len(p)<2 or not (math.isfinite(p[0]) and math.isfinite(p[1])):return None
            if not (6.5<=p[0]<=18.6 and 35.4<=p[1]<=47.2):return None
            k=point(p); h=p[2] if len(p)>2 else None
            if k not in height:height[k]=h
            elif height[k]!=h:height[k]=None
        for ar,br in zip(part,part[1:]):
            a,b=point(ar),point(br)
            if a==b:continue
            key=tuple(sorted((a,b)))
            if key in arcs:return None
            arcs.add(key);adj[a].append(b);adj[b].append(a)
    if not arcs or any(len(v)>2 for v in adj.values()):return None
    ends={p for p,v in adj.items() if len(v)==1}
    if len(ends) not in (0,2):return None
    # Prefer the source's orientation. An unordered set without a reliable
    # direction is held, not promoted as a documented starting point.
    start=point(parts[0][0]); last=point(parts[-1][-1])
    if ends and start not in ends:
        if last not in ends:return None
        start=last
    if start not in adj:return None
    walk=[start]; seen=set()
    for _ in arcs:
        nxt=next((q for q in adj[walk[-1]] if tuple(sorted((walk[-1],q))) not in seen),None)
        if nxt is None:return None
        seen.add(tuple(sorted((walk[-1],nxt))));walk.append(nxt)
    if seen!=arcs or (ends and walk[-1] not in ends) or (not ends and walk[-1]!=walk[0]):return None
    return [[*p,height[p]] for p in walk]

def distance(a,b):
    x,y=map(math.radians,a[:2]);u,v=map(math.radians,b[:2])
    h=math.sin((y-v)*.5)**2+math.cos(y)*math.cos(v)*math.sin((x-u)*.5)**2
    return 12742017*math.asin(math.sqrt(min(1,h)))

def main():
    report=collections.Counter(); by=collections.Counter()
    with gzip.open(sys.argv[1],'rt') as f:
        for line in f:
            r=json.loads(line);report['source']+=1
            if r.get('sda')!=4:report['not-validated']+=1;continue
            coords=orient(r.get('parts'))
            if not coords:report['ambiguous-or-unjoined-original']+=1;continue
            km=r.get('reported',{}).get('distanceKm')
            if not km:report['missing-distance']+=1;continue
            distances=[distance(a,b) for a,b in zip(coords,coords[1:])]
            total=sum(distances);loop=coords[0][:2]==coords[-1][:2]
            if len(coords)<4 or total<750:report['short-or-too-few-points']+=1;continue
            if abs(total-km*1000)>max(350,120*km):report['source-distance-conflict']+=1;continue
            if max(distances)>500:report['long-unconfirmed-edge']+=1;continue
            a=(r.get('startLabel') or '').strip();b=(r.get('endLabel') or '').strip()
            if not a or not b or (a.casefold()==b.casefold() and not loop):
                report['ambiguous-names']+=1;continue
            if re.match(r"^(?:(?:in |sulla |sul )?(?:vetta|cresta|crinale|anticima)\b|cima\s+(?:del|della|di|d')\b|quota\s+[2-9]\d{3}\b)",a,re.I):
                report['exposed-start-label']+=1;continue
            # Not road access and not a certification of today's passability.
            row=dict(id=r['osmId'],caiId=r['caiId'],sourceGeometry='INFOMONT',
                region=r['region'],grade=r['technicalCAI'],caiRef=r['ref'],caiName=r['name'],
                origin=a,destination=b,reported=r['reported'],sda=4,
                closure=r['availabilitySourceStatus'],loop=loop,coordinates=coords,
                sourceUpdatedAt=r['sourceUpdatedAt'],originalParts=len(r['parts']))
            by[r['region']]+=1
            print(json.dumps(row,separators=(',',':'),ensure_ascii=False))
    print(json.dumps(dict(preDedup=sum(by.values()),regions=by,counts=report)),file=sys.stderr)

if __name__=='__main__':main()

