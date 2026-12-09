from pathlib import Path
import collections, gzip,json,re,sys
src=Path(sys.argv[1])
m=json.load(open('live.json')); scope=set(json.load(open('scope.json'))['osmRelationIds'])
public={int(s.rsplit('-',1)[1]) for s in m['lookup'] if re.fullmatch(r'osm-(?:hiking|ferrata)-\d+',s)}
stage={}; regions={}; counts=collections.Counter(); by=collections.defaultdict(collections.Counter)
reject=re.compile(r'\b(?:ferrata|attrezzat[oa]|klettersteig)\b',re.I)
fragment=re.compile(r'\b(?:tratto|parte|segmento)\s+(?:n[.°]?\s*)?(?:[0-9]+|[IVX]{1,5})\b|\b(?:raccordo|diramazione|variante|collegamento)\b',re.I)
generic=re.compile(r'^\s*(?:(?:punto (?:di |d[ei]l )?)?(?:arrivo|partenza)(?: del)?\s+|(?:bivio|incrocio|intersezione)\s+)(?:sentiero|percorso)\b',re.I)
def qualified(r):
    if r['sda']!=4:return 'unvalidated_status'
    if r['technicalCAI'] not in ['T','E','EE'] or reject.search(' '.join(r[x] or '' for x in ('name','startLabel','endLabel'))):return 'discipline_or_grade'
    if r['availabilitySourceStatus'] in ('non percorribile','percorribile parzialmente','parzialmente percorribile'):return 'closure'
    if fragment.search(r['name'] or ''):return 'fragment_name'
    km=r['reported'].get('distanceKm')
    if not km or km<0.9:return 'short_or_unknown_length'
    a=(r['startLabel'] or '').strip(); b=(r['endLabel'] or '').strip()
    if not a or not b or (generic.search(a) and generic.search(b)):return 'endpoints'
    if not r['parts'] or sum(map(len,r['parts']))<10:return 'geometry'
    return 'qualified'
for p in sorted((src/'network-staging').glob('*.network.jsonl.gz')):
    region=p.name.split('.')[0]; regionids=set()
    for line in gzip.open(p,'rt'):
        r=json.loads(line); i=r['osmId']
        if not i or i in regionids:continue
        regionids.add(i); by[region]['catalogue']+=1
        if i in public: by[region]['online']+=1; continue
        if i not in scope:by[region]['outside_allowlist']+=1;continue
        stage.setdefault(i,[]).append({**r,'region':region})
proven={}; conflicts=set()
for i,records in stage.items():
    first=records[0]; q=qualified(first)
    if any((qualified(r), r['caiId'],r['parts'])!=(q,first['caiId'],first['parts']) for r in records[1:]):
        counts['source_conflict']+=1;continue
    counts[q]+=1
    for r in records: by[r['region']][q]+=1
    if q=='qualified':proven[i]=first
summary={'publicMapTotal':m['routeCount'],'uniqueMissingInScope':len(stage),'decisions':dict(counts),'perRegion':by}
print(json.dumps(summary,ensure_ascii=False),flush=True)
with gzip.open('reference.jsonl.gz','wt') as f:
    for r in proven.values():f.write(json.dumps(r,separators=(',',':'))+'\n')
with gzip.open('selection.json.gz','wt') as f:json.dump({'rows':[{'osm':i} for i in proven]},f)
