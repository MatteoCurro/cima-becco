import gzip,json,re,sys,collections
fragment=re.compile(r'\b(?:tratto|parte|segmento)\s+(?:n[.°]?\s*)?(?:[0-9]+|[IVX]{1,5})\b|\b(?:raccordo|diramazione|variante|collegamento)\b',re.I)
placeholder=re.compile(r'^\s*(?:(?:punto (?:di |d[ei]l )?)?(?:arrivo|partenza)(?: del)?\s+|(?:bivio|incrocio|intersezione)\s+)(?:sentiero|percorso)\b',re.I)
seen=set(); rcount=collections.Counter(); good=0
for path in sys.argv[1:]:
 f=gzip.open(path,'rt') if path.endswith('.gz') else open(path)
 with f:
  for line in f:
   r=json.loads(line); i=r['id']
   if i in seen:continue
   seen.add(i); name=r.get('caiName') or ''; a=(r.get('origin') or '').strip(); b=(r.get('destination') or '').strip()
   if fragment.search(name) or (placeholder.search(a) and placeholder.search(b)):
     rcount['fragment_or_link']+=1; continue
   if not a or not b or (a.casefold()==b.casefold() and not r['loop']):
     rcount['uncertain_endpoints']+=1; continue
   if (r['reported'].get('distanceKm') or 0)<1:
     rcount['short_reported']+=1; continue
   good+=1; print(json.dumps(r,separators=(',',':'),ensure_ascii=False))
print(json.dumps(dict(exactUnique=len(seen),geometryScreened=good,held=rcount)),file=sys.stderr)
