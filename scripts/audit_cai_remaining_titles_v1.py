#!/usr/bin/env python3
"""Dry run only: candidate titles and departure-label holds, no public writes.

A title earned here does not establish access, opening, or the physical
orientation of the geometry. Only traceable source names are used.
"""
import argparse, collections, gzip, json, re, unicodedata
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('stage',type=Path)
p.add_argument('proofs',type=Path)
p.add_argument('duplicate_shape',type=Path)
p.add_argument('manifest',type=Path)
a=p.parse_args()
def clean(v):
    return re.sub(r'\s+',' ',unicodedata.normalize("NFC",v or '').strip())
def folded(v):
    return clean(v).casefold()
az=re.compile(r'[^\W\d_]{3}',re.U)
fragment=re.compile(r'\b(?:raccordo|diramazione|variante|collegamento|alternativa|scorciatoia)\b|\b(?:tratto|segmento)\s+(?:n[.°]?\s*)?(?:[0-9]+|[IVX]{1,5})\b',re.I)
grade_hazard=re.compile(r'\b(?:ferrata|attrezzat[oa]|klettersteig)\b',re.I)
elevated=re.compile(r"^(?:(?:in |sulla |sul )?(?:vetta|cresta|crinale|anticima)\b|cima\s+(?:del|della|di|d['’])\b|quota\s+[2-9]\d{3}\b)",re.I)
cross_only=re.compile(r"^(?:bivio|bv\.|biv\.|incrocio|intersezione|innesto|allaccio|intersezione con)\s+(?:(?:con|del|della|al)\s+)?(?:(?:sentiero|percorso|cai)\s*)?(?:[a-z]?[0-9]|(?:sentiero|percorso)\b)",re.I)
generic_end=re.compile(r"^(?:(?:punto (?:di |d[ei]l )?)?(?:arrivo|partenza)(?: del)?\s+)(?:sentiero|percorso)\b",re.I)
placeholder=re.compile(r'\b(?:noRef|noFrom|noTo|noName)\b')
only_code=re.compile(r'^(?:(?:CAI|sentiero|percorso)\s+)?[A-Za-z]?[0-9]+[A-Za-z]?(?:\s*[-–/]\s*[A-Za-z]?[0-9]+[A-Za-z]?)?$',re.I)
def meaningful(v):
    return bool(3<=len(v)<=120 and az.search(v) and not re.search(r'[<>]',v) and not placeholder.search(v) and not only_code.fullmatch(v) and not re.fullmatch(r"(?:sentiero|percorso)\s+[A-Z]",v,re.I) and not cross_only.search(v) and not generic_end.search(v))

assert meaningful("Noto Antica") and not meaningful("noRef - noFrom - noTo")
assert not meaningful("CAI 512") and not meaningful("Bivio sentiero 541")
assert not meaningful("Bv. sentiero 541") and not meaningful("Sentiero S")
assert meaningful("Bivio Addolì") and elevated.search("Cresta Serra del Salifizio")
def make_title(d):
    src=clean(d.get('name')); pre=clean(d.get('startLabel')); post=clean(d.get('endLabel')); ref=clean(d.get('ref'))
    if len(ref)>14 or not re.fullmatch(r"[a-z0-9][a-z0-9 -]*",ref,re.I):ref=''
    rs=re.escape(ref)
    if ref:
        src=re.sub(r'^'+rs+r'\s*[·:–—-]\s*','',src,flags=re.I)
    if meaningful(src) and not src.casefold().startswith(('sentiero da unire','percorso senza nome')):
        label=src
        source='original'
    elif meaningful(pre) and meaningful(post) and folded(pre)!=folded(post):
        label=f"Da {pre} a {post}"
        source='namedEndpoints'
    elif ref and (meaningful(pre) or meaningful(post)):
        label=pre if meaningful(pre) else post
        source='oneNamedEndpoint'
    else:
        return None,None
    if len(label)>100:
        pick=next((v for v in (pre,post) if meaningful(v) and len(v)<=77),"")
        if not (pick and ref):return None,None
        label=pick;source='oneNamedEndpoint'
    if ref and not re.search(r'(?<!\w)'+rs+r'(?!\w)',label,re.I):
        label=label+' · '+ref
    return (label,source) if len(label)<=100 else (None,None)
data=json.loads(a.proofs.read_text())
proofs={int(x['osmId']):x for x in data['rows']}
live=json.loads(a.manifest.read_text())['lookup']
pairs=json.loads(a.duplicate_shape.read_text())
identical={int(q['slug'].rsplit('-',1)[1]) for q in pairs if q['sameEdges']}
variant={int(q['slug'].rsplit('-',1)[1]) for q in pairs if q['source']=='sameBatch' and not q['sameEdges']}
def facts(d):
    return tuple(clean(d.get(k)) for k in ('name','startLabel','endLabel','ref','technicalCAI','availabilitySourceStatus'))
reconciled={}
conflicts=set()
for f in sorted(a.stage.glob('*.network.jsonl.gz')):
    region=int(f.name.split('.')[0])
    with gzip.open(f,'rt') as t:
        for l in t:
            d=json.loads(l)
            i=d['osmId']; pr=proofs.get(i)
            if not pr or pr['regionalSourceId']!=region or d['sda']!=pr['sda'] or d['caiId']!=pr['caiId']:continue
            prev=reconciled.get(i)
            if prev is not None and facts(prev)!=facts(d):conflicts.add(i)
            reconciled[i]=d
assert set(proofs)==set(reconciled)
held={};review=[]
for i,d in sorted(reconciled.items()):
    pr=proofs[i]
    if i in conflicts: reason='sourceConflict'
    elif f'osm-hiking-{i}' in live or f'osm-ferrata-{i}' in live:reason='alreadyPublic'
    elif i in identical:reason='sameEdges'
    elif i in variant:reason='potentialVariant'
    elif grade_hazard.search(' '.join(clean(d.get(k)) for k in ('name','startLabel','endLabel'))):reason='viaFerrataReview'
    elif fragment.search(clean(d.get('name'))):reason='fragmentOrVariant'
    elif folded(d.get('availabilitySourceStatus')) in {'non percorribile','parzialmente percorribile','percorribile parzialmente','chiuso'}:reason='sourceRestriction'
    elif elevated.search(clean(d.get('startLabel'))) or all(re.match(r'^(?:cima|vetta|cresta)\s',clean(d.get(k)),re.I) for k in ('startLabel','endLabel')):reason='apexAsStart'
    elif not meaningful(clean(d.get('startLabel'))):reason='startLabelMissingOrGeneric'
    else:reason=None
    title,using=make_title(d)
    if not reason and not title:reason='noUsefulTitle'
    row=dict(osmId=i,caiId=d['caiId'],sda=d['sda'],regionalSourceId=pr['regionalSourceId'],
        startLabel=clean(d.get('startLabel')),endLabel=clean(d.get('endLabel')),title=title,titleSource=using)
    if reason:
        held[i]=dict(row,reason=reason)
    else:
        review.append(dict(row,departure="sourceLabelOnly; geometry orientation/access/opening not asserted"))
print(json.dumps(dict(scope="draft titles only; no release or access assertion",total=len(proofs),remaining=len(review),
    held=collections.Counter(q['reason'] for q in held.values()),titleSources=collections.Counter(q['titleSource'] for q in review),
    bySda=collections.Counter(t['sda'] for t in review),byRegion=collections.Counter(t['regionalSourceId'] for t in review),
    candidateRows=review,heldRows=list(held.values())),ensure_ascii=False,indent=2))

