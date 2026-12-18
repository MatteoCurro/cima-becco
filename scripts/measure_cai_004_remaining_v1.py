#!/usr/bin/env python3
"""Compute an upper bound for CAI bulk 004 against current catalogs. Never write routes."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

def read(path):
    return json.loads(path.read_bytes())

def verify_parts(preview, parts):
    batch, = [b for b in read(preview)['batches'] if b['id'] == '004']
    ids = set()
    for part in batch['parts']:
        raw = (parts / part['file']).read_bytes()
        if hashlib.sha256(raw).hexdigest() != part['sha256']:
            raise ValueError(f'Bad checksum: {part["file"]}')
        rows = json.loads(gzip.decompress(raw))
        if len(rows) != part['count']:
            raise ValueError('Part count mismatch')
        for row in rows:
            slug = row['slug']
            if not slug.startswith('osm-hiking-'):
                raise ValueError(f'Unexpected slug: {slug}')
            ident = int(slug.removeprefix('osm-hiking-'))
            if ident in ids:
                raise ValueError(f'Duplicate draft identity: {ident}')
            ids.add(ident)
    if len(ids) != batch['count']:
        raise ValueError('Batch count mismatch')
    return ids

def bound(ids, exact_holds, pending, overlap_holds, reserves, raw, live, signed_ids):
    if overlap_holds - pending or exact_holds & pending or (exact_holds | pending) - ids:
        raise ValueError('Operator hold data is inconsistent')
    if ids & reserves:
        raise ValueError('A documented reserve is already in the draft')
    def conflicts(z):
        return {ident for ident in z if any(
            f'osm-{kind}-{ident}' in catalog for catalog in (raw, live) for kind in ('hiking', 'ferrata')
        )}
    collisions = conflicts(ids)
    unavailable = exact_holds | overlap_holds | collisions | (ids - signed_ids)
    eligible_reserves = (reserves & signed_ids) - conflicts(reserves)
    review = pending - unavailable
    ceiling = len(ids - unavailable) + len(eligible_reserves)
    return dict(
        scope='Optimistic ceiling only, never a release authorization or open-status assessment',
        original=len(ids), exactHolds=sorted(exact_holds), operatorOverlapHolds=sorted(overlap_holds),
        currentCatalogCollisions=sorted(collisions), missingSignedIdentities=sorted(ids - signed_ids),
        pendingNotOtherwiseExcluded=sorted(review), reservesNotNowInCatalog=sorted(eligible_reserves),
        maxIfAllPendingResolved=ceiling, maxIfPendingAllHeld=ceiling - len(review),
        shortfallTo400AtBest=max(0,400-ceiling),
        shortfallTo400IfAllPendingHeld=max(0,400-ceiling+len(review)),
    )

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for argument in ('parts','preview','notes','park_crosscheck','raw','live','signed','release'):
        parser.add_argument(argument, type=Path)
    p = parser.parse_args()
    confirmed = read(p.release)
    raw_signed = p.signed.read_bytes()
    if hashlib.sha256(raw_signed).hexdigest() != confirmed['idsSha256']:
        raise ValueError('Signed ID checksum mismatch')
    n, c = read(p.notes), read(p.park_crosscheck)
    r = bound(verify_parts(p.preview,p.parts),
        {x['osmId'] for x in n['excludedByIdentity']}, {x['osmId'] for x in n['review']},
        set(c['operatorOverlapHoldIds']), set(c['documentedReserves']),
        read(p.raw)['lookup'], read(p.live)['lookup'], set(json.loads(raw_signed)))
    print(json.dumps(r,ensure_ascii=False,indent=2))

if __name__ == '__main__':
    main()
