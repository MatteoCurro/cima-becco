#!/usr/bin/env python3
"""Read-only comparison of one local OSM snapshot and one CAI route. Not an eligibility gate."""
import argparse
from collections import Counter
from datetime import datetime
from decimal import Decimal
import hashlib
import json
from pathlib import Path


def instant(value):
    dt = datetime.fromisoformat(value)
    if dt.tzinfo is None:
        raise ValueError("OSM timestamps must include an offset")
    return dt


def members(osm, rid, cutoff=None):
    """Select precisely one version of every referenced object, fail closed on gaps."""
    grouped = {}
    cutoff = instant(cutoff) if cutoff else None
    for e in osm["elements"]:
        key = (e["type"], e["id"])
        grouped.setdefault(key, []).append(e)

    def at(key):
        versions = grouped.get(key, [])
        if cutoff:
            versions = [v for v in versions if instant(v["timestamp"]) <= cutoff]
        if len(versions) != 1 or versions[0].get("visible") is False:
            raise ValueError(f"Missing, invisible, or ambiguous OSM snapshot object: {key}")
        return versions[0]

    relation = at(("relation", rid))
    tags = relation.get("tags", {})
    if tags.get("type") != "route" or tags.get("route") != "hiking":
        raise ValueError("Expected OSM hiking relation")
    paths = []
    ways = []
    for m in relation["members"]:
        if m["type"] == "node" and m.get("role") in ("guidepost", "information"):
            continue
        if m["type"] != "way" or m.get("role", "") not in ("", "forward", "backward"):
            raise ValueError("Unexpected member or route role; manual review required")
        w = at(("way", m["ref"]))
        if len(w["nodes"]) < 2:
            raise ValueError("Empty OSM way")
        paths.append((w["nodes"], m.get("role", "")))
        ways.append(w)
    chains = [[]]
    for path, role in paths:
        orientations = [path] if role == "forward" else [path[::-1]] if role == "backward" else [path, path[::-1]]
        options = [c + p[(1 if c else 0):] for c in chains for p in orientations if not c or c[-1] == p[0]]
        chains = [list(c) for c in dict.fromkeys(map(tuple, options))]
        if not chains or len(chains) > 16:
            raise ValueError("Disconnected or ambiguous ordered OSM members")
    if len(chains) != 1 or len(chains[0]) < 2:
        raise ValueError("Cannot prove a unique ordered OSM path")
    ids = chains[0]
    nodes = {k: at(("node", k)) for k in set(ids)}
    line = [(nodes[k]["lon"], nodes[k]["lat"]) for k in ids]
    return relation, ids, line, nodes, ways


def comparison(osm, cai, rid, cutoff=None):
    relation, ids, line, nodes, ways = members(osm, rid, cutoff)
    props, geometry = cai["properties"], cai["geometry"]
    claims = {int(props[k]) for k in ("osm_id", "relation_id") if props.get(k) is not None}
    if claims != {rid}:
        raise ValueError("CAI and OSM identity mismatch")
    if geometry["type"] not in ("LineString", "MultiLineString"):
        raise ValueError("Expected CAI line or multiline")
    parts = geometry["coordinates"] if geometry["type"] == "MultiLineString" else [geometry["coordinates"]]
    if not parts or any(len(p) < 2 for p in parts):
        raise ValueError("Empty CAI geometry")
    parts = [[tuple(x[:2]) for x in p] for p in parts]

    def edges(lines):
        # Ignore zero-length repetitions but preserve all nonzero traversal multiplicities.
        return Counter(tuple(sorted((a, b))) for line in lines for a, b in zip(line, line[1:]) if a != b)

    a, b = edges([line]), edges(parts)
    def denied(tags):
        foot = tags.get("foot")
        return (foot in ("private", "no", "use_sidepath") or
                tags.get("access") in ("private", "no") and
                foot not in ("yes", "designated", "official", "permissive"))
    blocked = sorted({w["id"] for w in ways if denied(w.get("tags", {}))})
    barriers = sorted(k for k, e in nodes.items() if e.get("tags", {}).get("barrier") and
                      e["tags"].get("foot") not in ("yes", "designated", "official", "permissive"))
    return {
        "osmId": rid, "version": relation["version"], "timestamp": relation["timestamp"],
        "caiId": props.get("id"), "ref": relation["tags"].get("ref"),
        "cutoff": cutoff, "vertexCount": len(ids), "startNode": ids[0], "endNode": ids[-1],
        "nativeLoop": ids[0] == ids[-1], "exactEdgeMultiset": bool(a) and a == b,
        "onlyOsmEdges": sum((a - b).values()), "onlyCaiEdges": sum((b - a).values()),
        "taggedBlockedWays": blocked, "barriersUnqualified": barriers,
        "provesCurrentOpening": False,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--osm", type=Path, required=True)
    parser.add_argument("--cai", type=Path, required=True)
    parser.add_argument("--id", type=int, required=True)
    parser.add_argument("--cutoff")
    arg = parser.parse_args()
    o, c = arg.osm.read_bytes(), arg.cai.read_bytes()
    result = comparison(json.loads(o, parse_float=Decimal), json.loads(c, parse_float=Decimal),
                        arg.id, arg.cutoff)
    result["sourceSha256"] = [hashlib.sha256(x).hexdigest() for x in (o, c)]
    print(json.dumps(result, indent=2))
    return 0 if result["exactEdgeMultiset"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
