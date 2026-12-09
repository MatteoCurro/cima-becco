"""Read-only geometrical audit: does not infer a publishable itinerary."""
import argparse
from collections import Counter
import glob
import gzip
import json
import math
from pathlib import Path
import re

def metres(a, b):
    x, y = map(math.radians, a[:2])
    X, Y = map(math.radians, b[:2])
    k = math.sin((y-Y)/2)**2 + math.cos(y)*math.cos(Y)*math.sin((x-X)/2)**2
    return 12742000 * math.asin(min(1.0, math.sqrt(k)))

def shape(route):
    points = [tuple(p[:2]) for p in route["coordinates"]]
    if len(points) < 2:
        raise ValueError(f"Too few points: {route['slug']}")
    gap = metres(points[0], points[-1])
    exactly_closed = points[0] == points[-1]
    direct_return = exactly_closed and len(points) >= 5 and points == points[::-1]
    segments = [tuple(sorted((a, b))) for a, b in zip(points, points[1:]) if a != b]
    repeated_edges = sum(v-1 for v in Counter(segments).values())
    state = (
        "exact_backtrack" if direct_return else
        "closed_candidate" if exactly_closed and len(set(points)) >= 3 else
        "degenerate" if exactly_closed else
        "near_open_review" if gap <= 100 else "open"
    )
    return {"slug": route["slug"], "loop": route.get("loop", False), "shape": state,
            "gapM": round(gap, 3), "pointCount": len(points),
            "repeatedEdges": repeated_edges,
            "titleMentionsLoop": bool(re.search(r"\banello\b", route["name"], re.I)),
            "geometryDoesNotProveItineraryOrOpening": True}

def audit(live, routes):
    ids = set()
    rows = []
    for r in routes:
        slug = r["slug"]
        if slug in ids: raise ValueError(f"Duplicate candidate slug: {slug}")
        ids.add(slug)
        if slug not in live and slug.replace("osm-hiking-", "osm-ferrata-") not in live:
            rows.append(shape(r))
    counts = dict(sorted(Counter(r["shape"] for r in rows).items()))
    return {"scope": "draft geometry only", "inputCount": len(ids), "liveCount": len(live),
            "netAudited": len(rows), "shapeCounts": counts, "publication": False,
            "loopFlagMismatches": [r for r in rows
                                   if r["loop"] != (r["shape"] in {"closed_candidate", "exact_backtrack"})],
            "checkedCandidates": [r for r in rows
                                  if r["shape"] != "open" or r["titleMentionsLoop"]
                                  or r["slug"] in ("osm-hiking-140259", "osm-hiking-141481")]}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live-manifest", type=Path, required=True)
    parser.add_argument("--parts", required=True, help="Local glob for existing originals")
    parser.add_argument("--reserves", type=Path, required=True)
    args = parser.parse_args()
    live = json.loads(args.live_manifest.read_text())["lookup"]
    names = sorted(glob.glob(args.parts)); assert names, "No original parts"
    paths = [*map(Path, names), args.reserves]
    routes = []
    for p in paths:
        with gzip.open(p) as f:
            j = json.load(f)
        routes.extend(j["routes"] if isinstance(j, dict) else j)
    print(json.dumps(audit(live, routes), indent=2))

if __name__ == "__main__":
    main()
