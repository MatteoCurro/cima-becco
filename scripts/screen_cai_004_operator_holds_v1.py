#!/usr/bin/env python3
"""Read-only CAI batch screen against recorded operator restrictions.

Exact IDs are matched only after officially corroborating the code and route
identity. Partial, conflicting, or overlapping matches remain review items,
never an automatic closure or implied opening. Does not produce release data.
"""
import argparse,gzip,hashlib,json
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('parts',type=Path)
p.add_argument('preview_manifest',type=Path)
p.add_argument('operator_notes',type=Path)
a=p.parse_args()
batch=next(x for x in json.loads(a.preview_manifest.read_text())['batches'] if x['id']=='004')
included={}
for p in batch['parts']:
 b=(a.parts/p['file']).read_bytes()
 if hashlib.sha256(b).hexdigest()!=p['sha256']:raise SystemExit('SHA mismatch')
 rows=json.loads(gzip.decompress(b))
 assert len(rows)==p['count']
 for r in rows:
  ident=int(r['slug'].removeprefix('osm-hiking-'))
  assert ident not in included
  included[ident]=r
assert len(included)==batch['count']
notes=json.loads(a.operator_notes.read_text())
holds={}
for item in notes['excludedByIdentity']:
 i=item['osmId']
 assert i in included and i not in holds
 assert included[i]['caiTrailNumber'].casefold()==item['ref'].casefold()
 holds[i]=item
unknown=notes['review']
assert not ({o['osmId'] for o in unknown}&holds.keys())
assert all(o['osmId'] in included for o in unknown)
print(json.dumps(dict(batch=batch['id'],original=len(included),confirmedHolds=len(holds),
 maximumRemaining=len(included)-len(holds),releaseGate=400,
 nominalReady=False,excluded=sorted(holds),underReview=sorted(o['osmId'] for o in unknown)),
 ensure_ascii=False,indent=2))
