#!/usr/bin/env python3
"""DIGIWAY official WFS: bounded *source-only* FC1/FC2 schema pilot (G0).

FC1 is harmonised physical transport/path network; FC2 is harmonised hiking
itineraries. Never conflate their feature IDs or inherit SAT/OSM identities.
Never infer safety, open/closed state, ferrata subtype or graph connections
from coordinate proximity. Requires real WFS metadata before GetFeature.

Source: https://www.europaregion.info/it/euregio/progetti/sostenibilita/
digiway-geodati-per-la-sicurezza-in-montagna/
software-per-larmonizzazione-dei-dati-ufficiali-dei-sentieri/
"""
from __future__ import annotations

import argparse
from collections import Counter
from datetime import datetime, timezone
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "build/trail-digiway-source-g0"
CHANNEL = "DIGIWAY_OFFICIAL_WFS_FC1_FC2_G0_V1"
LANDING = "https://www.europaregion.info/it/euregio/progetti/sostenibilita/digiway-geodati-per-la-sicurezza-in-montagna/software-per-larmonizzazione-dei-dati-ufficiali-dei-sentieri/"
SERVICE = "https://mapserver-wfs-digiway-prod.movinglayers.eu/mapserver"
MAPFILE = "/etc/mapserver/digiway.map"  # published in official map tile URL
BBOX = (11.72, 46.43, 11.78, 46.48)  # Fassa: known SAT trails; lon, lat
MAX_FEATURES = 80
RADIUS_M = 6378137.0  # EPSG:3857 WGS84 Pseudo-Mercator
MAX_CAPABILITIES_BYTES = 4_000_000
MAX_GEOJSON_BYTES = 18_000_000
NAME = re.compile(r"^(?:[A-Za-z_][A-Za-z0-9_]*:)?[A-Za-z_][A-Za-z0-9_]*$")


def raw_get(url, params, max_bytes, timeout=32):
    uri = url + "?" + urlencode(params)
    req = Request(uri, headers={"User-Agent": "CimaBecco-DIGIWAY-source-audit/1.0 (cimabecco.it)",
                                "Accept": "application/json, application/xml, text/xml, */*"})
    try:
        with urlopen(req, timeout=timeout) as response:
            raw = response.read(max_bytes + 1)
            status = response.status
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        raise ValueError(f"Official DIGIWAY WFS failed: {type(exc).__name__} {str(exc)[:160]}") from exc
    if status != 200 or len(raw) > max_bytes or not raw:
        raise ValueError("Official DIGIWAY WFS response is empty or exceeds pilot bounds")
    if raw[:200].lstrip().lower().startswith((b"<!doctype html", b"<html")):
        raise ValueError("Unexpected HTML instead of WFS source")
    return raw, uri


def xml_root(raw):
    if len(raw) > MAX_CAPABILITIES_BYTES or any(
        x in raw.upper() for x in (b"<!DOCTYPE", b"<!ENTITY")
    ):
        raise ValueError("Untrusted WFS XML document / unbounded size")
    try:
        return ET.fromstring(raw)
    except ET.ParseError as exc:
        raise ValueError(f"Invalid WFS XML: {str(exc)[:120]}") from exc


def local(tag):
    return tag.rsplit("}", 1)[-1]


def capability_layers(xml_bytes):
    root = xml_root(xml_bytes)
    if local(root.tag) not in ("WFS_Capabilities", "WFS_Capability", "WFS_Capabilities"):
        raise ValueError("Not official WFS capabilities metadata")
    layers = []
    for ft in root.iter():
        if local(ft.tag) != "FeatureType":
            continue
        name = next((x.text.strip() for x in ft if local(x.tag) == "Name"
                     and isinstance(x.text, str) and x.text.strip()), None)
        if name and NAME.fullmatch(name):
            layers.append(name)
    if not layers:
        raise ValueError("WFS feature layer list empty")
    mapping = {}
    for key in ("FC1", "FC2"):
        matches = [name for name in layers if
                   re.search(rf"(^|[^A-Z0-9]){key}([^A-Z0-9]|$)",
                             name.upper())]
        # Actual official WFS advertises both FC1_latest and FC1_optimized.
        # Prefer the explicitly named source's "latest" variant; never
        # silently infer that "optimized" is equivalent or authoritative.
        preferred = [name for name in matches if name.split(":")[-1].upper() == key + "_LATEST"]
        selected = preferred if len(preferred) == 1 else matches
        if len(selected) != 1:
            raise ValueError(f"WFS {key} advertised layer ambiguous/missing: {matches[:8]}")
        mapping[key] = selected[0]
    if mapping["FC1"] == mapping["FC2"]:
        raise ValueError("FC1 and FC2 cannot be one source feature layer")
    return mapping, layers



def source_layer_crs(xml_bytes, selected_names):
    """Use CRS declared by source FeatureType, not guessed from a WGS84 bbox."""
    root = xml_root(xml_bytes)
    found = {}
    for feature in root.iter():
        if local(feature.tag) != "FeatureType":
            continue
        name = next((x.text.strip() for x in feature if local(x.tag) == "Name"
                     and isinstance(x.text, str) and x.text.strip()), None)
        if name not in selected_names.values():
            continue
        crs = [x.text.strip().upper() for x in feature
               if local(x.tag) in ("SRS", "DefaultSRS")
               and isinstance(x.text, str) and x.text.strip()]
        if len(crs) != 1 or crs[0] not in ("EPSG:3857", "EPSG:4326"):
            raise ValueError(f"WFS source CRS ambiguous/unrecognized for {name}: {crs}")
        found[name] = crs[0]
    if set(found) != set(selected_names.values()):
        raise ValueError("Missing WFS source CRS for selected layers")
    return {key: found[name] for key, name in selected_names.items()}


def to_mercator(point):
    """A bounded exact Pseudo-Mercator source query, *not* a topology join."""
    lng, lat = point
    if not (-180 < lng < 180 and -85 < lat < 85):
        raise ValueError("Point outside EPSG:3857 limits")
    return [RADIUS_M * math.radians(lng),
            RADIUS_M * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))]


def from_mercator(point):
    x, y = point
    if not (-20037509 <= x <= 20037509 and -20037509 <= y <= 20037509):
        raise ValueError("Source point outside EPSG:3857 limits")
    return [math.degrees(x / RADIUS_M),
            math.degrees(2 * math.atan(math.exp(y / RADIUS_M)) - math.pi / 2)]


def bbox_in_source_crs(bbox, crs):
    validate_bbox(bbox)
    if crs == "EPSG:4326":
        return list(bbox)
    if crs != "EPSG:3857":
        raise ValueError("Unsupported source CRS for bounded WFS query")
    west, south = to_mercator(bbox[:2])
    east, north = to_mercator(bbox[2:])
    return [west, south, east, north]


def get_capabilities():
    failures = []
    # WFS1.0 expresses bbox as longitude/latitude consistently. Query metadata
    # variants first; never reuse guessed fc1/fc2 type names.
    for map_setting in (None, MAPFILE):
        params = {"SERVICE": "WFS", "REQUEST": "GetCapabilities",
                  "VERSION": "1.0.0"}
        if map_setting:
            params["MAP"] = map_setting
        try:
            raw, uri = raw_get(SERVICE, params, MAX_CAPABILITIES_BYTES)
            names, all_layers = capability_layers(raw)
            crs_map = source_layer_crs(raw, names)
            return raw, uri, params, names, crs_map, all_layers, failures
        except ValueError as exc:
            failures.append({"configuration": "published_mapfile" if map_setting else "default",
                             "error": str(exc)[:210]})
    raise ValueError("No source WFS capabilities validated; " + json.dumps(failures))


def validate_bbox(bbox):
    if (len(bbox) != 4 or not all(type(x) in (int, float) and math.isfinite(x)
                                  for x in bbox)):
        raise ValueError("Invalid bounded DIGIWAY bbox")
    w, s, e, n = bbox
    if not (6 <= w < e <= 20 and 35 <= s < n <= 48 and
            e - w <= .16 and n - s <= .16):
        raise ValueError("DIGIWAY G0 bbox too wide or outside Alpine zone")


def fetch_layer(layer, metadata_params, bbox, max_features, source_crs):
    validate_bbox(bbox)
    if not NAME.fullmatch(layer) or not 1 <= max_features <= MAX_FEATURES:
        raise ValueError("WFS layer name/features not source validated")
    source_bbox = bbox_in_source_crs(bbox, source_crs)
    failures = []
    for output_format in ("geojson", "application/json"):
        params = {
            "SERVICE": "WFS", "VERSION": "1.0.0", "REQUEST": "GetFeature",
            "TYPENAME": layer, "SRSNAME": source_crs,
            "BBOX": ",".join(f"{x:.3f}" for x in source_bbox)
                    + ("," + source_crs if source_crs == "EPSG:3857" else ""),
            "MAXFEATURES": max_features, "OUTPUTFORMAT": output_format,
        }
        if metadata_params.get("MAP"):
            params["MAP"] = metadata_params["MAP"]
        try:
            raw, uri = raw_get(SERVICE, params, MAX_GEOJSON_BYTES, timeout=55)
            result = json.loads(raw)
            validate_collection(result, bbox, max_features, source_crs)
            return raw, result, uri, failures
        except (ValueError, json.JSONDecodeError) as exc:
            failures.append(f"{output_format}: {str(exc)[:180]}")
    raise ValueError("WFS GetFeature did not return valid bounded GeoJSON: " +
                     "; ".join(failures))


def points_of_geometry(geom):
    if not isinstance(geom, dict):
        return []
    kind, coordinates = geom.get("type"), geom.get("coordinates")
    if kind == "LineString":
        lines = [coordinates]
    elif kind == "MultiLineString":
        lines = coordinates
    else:
        return []
    if not isinstance(lines, list):
        return []
    points = []
    for line in lines:
        if not isinstance(line, list):
            return []
        for p in line:
            if (not isinstance(p, (list, tuple)) or len(p) < 2 or
                not all(type(v) in (int, float) and math.isfinite(v) for v in p[:2])):
                return []
            points.append(p[:2])
    return points


def validate_collection(payload, bbox, max_features, source_crs='EPSG:4326'):
    validate_bbox(bbox)
    if (not isinstance(payload, dict) or payload.get("type") != "FeatureCollection" or
        not isinstance(payload.get("features"), list)):
        raise ValueError("Expected valid official GeoJSON FeatureCollection")
    features = payload["features"]
    if len(features) > max_features:
        raise ValueError("Source pagination limit ignored; never silently truncate")
    w, s, e, n = bbox
    for feature in features:
        if not isinstance(feature, dict) or feature.get("type") != "Feature":
            raise ValueError("GeoJSON feature record invalid")
        if not isinstance(feature.get("properties"), dict):
            raise ValueError("GeoJSON attributes missing")
        pts = points_of_geometry(feature.get("geometry"))
        if not pts:
            raise ValueError("Missing/invalid source LineString geometry")
        if source_crs == "EPSG:3857":
            try:
                points_ll = [from_mercator(p) for p in pts]
            except ValueError as exc:
                raise ValueError("Invalid EPSG3857 source geometry") from exc
        elif source_crs == "EPSG:4326":
            points_ll = pts
        else:
            raise ValueError("Unrecognized WFS feature CRS")
        if not all(6 <= p[0] <= 20 and 35 <= p[1] <= 48 for p in points_ll):
            raise ValueError("Missing/invalid EPSG4326 line geometry")
        if not any(w - .005 <= p[0] <= e + .005 and
                   s - .005 <= p[1] <= n + .005 for p in points_ll):
            # Crossing a bbox with no interior vertices is possible, but must
            # be explicitly reviewed rather than declared a spatial match.
            raise ValueError("Source geometry does not have any point in pilot bbox")


def audit_layer(payload, raw, name, source_url, bbox, source_crs):
    features = payload["features"]
    keys = Counter()
    value_examples = {}
    complete_ids = 0
    explicit_technical = Counter()
    nonempty_fields = Counter()
    geometry_types = Counter()
    selected_distributions = {}
    watch_fields = {
        "PATH_CODE", "TYPE_CODE", "TYPE_I", "DIFFCLASS_I",
        "RESPORGPATH_I", "RESPORGGIS_I", "DATA_STATUS", "DRAWCLASS_I",
        "TRAILCLOSURE_STARTDATE", "TRAILCLOSURE_ENDDATE", "TRAILCLOSURE_DESCRIPTION",
    }
    for feature in features:
        props = feature["properties"]
        keys.update(props.keys())  # counts key presence, not numeric/string field values
        geometry_types[feature["geometry"]["type"]] += 1
        nonempty_fields.update(k for k,v in props.items() if v is not None and v != "")
        for k in watch_fields & props.keys():
            value = props.get(k)
            if value is not None and value != "":
                selected_distributions.setdefault(k,Counter())[str(value)[:100]] += 1
        if feature.get("id") not in (None, ""):
            complete_ids += 1
        for k, v in props.items():
            if k not in value_examples and isinstance(v, (str, int, float, bool)) and v != "":
                value_examples[k] = str(v)[:90]
        for k, v in props.items():
            if any(s in k.lower() for s in ("ferrat", "difficulty", "class", "equip", "status", "access", "closed", "ref", "source")):
                explicit_technical[k] += sum(v is not None and v != "" for _ in [0])
    return {
        "wfsTypeName": name, "sourceUrl": source_url,
        "sourceGeometryCrs": source_crs,
        "originalGeometryPreservedInSourceCrs": True,
        "originalResponseSha256": sha256(raw).hexdigest(),
        "sourceFeatures": len(features), "geoJsonIdPresent": complete_ids,
        "sourceFeaturesWithoutExplicitId": len(features)-complete_ids,
        "sampleAtQueryLimitPotentiallyTruncated": len(features) >= MAX_FEATURES,
        "sourceGeometryTypeCounts": dict(sorted(geometry_types.items())),
        "attributePresence": dict(sorted(keys.items())),
        "nonEmptyAttributeCounts": dict(sorted(nonempty_fields.items())),
        "selectedOriginalValueDistribution": {
            k: dict(sorted(v.items())) for k, v in sorted(selected_distributions.items())
            if len(v) <= 40
        },
        "sourceAttributeSamplesUninterpreted": dict(sorted(value_examples.items())),
        "potentialRelevantFieldsToVerify": dict(sorted(explicit_technical.items())),
        "sourceFeatureIdentifiersStableVerified": False,
        "dataStatusFieldDocumentedAs": "last_source_upload_or_update_datetime",
        "dataStatusIndicatesCurrentTraversability": False,
        "fc2PathCodeDocumentedAs": "responsible_organisation_path_number_not_feature_id",
        "fc2SegmentedOnFc1Structure": True if name.upper().startswith("FC2") else None,
        "sourceManual": "https://www.europaregion.info/fileadmin/downloads/2_Projekte_Files/Nachhaltigkeit/digiway/downloads/Software_MovingLayers/DIGIWAY_Software_Datasets_G1_UserManual_FINAL.pdf",
        "sourceManualDate": "2026-05-12",
        "officialSATCodeCrosswalkVerified": False,
        "officialFerrataSubtypeVerified": False,
        "routeNetworkTopologyVerified": False,
        "bboxLimited": [*bbox],
        "maxFeaturesApplied": MAX_FEATURES,
        "completeRegionalCoverage": False,
    }


def build_audit(raw_caps, uri_caps, names, all_layers, fc_data, bbox, errors, crs_map=None):
    if set(fc_data) != {"FC1", "FC2"}:
        raise ValueError("Both distinct DIGIWAY sources must be sampled")
    crs_map = crs_map or {"FC1":"EPSG:4326","FC2":"EPSG:4326"}
    layers = {}
    for kind in ("FC1", "FC2"):
        raw, payload, uri = fc_data[kind]
        validate_collection(payload, bbox, MAX_FEATURES, crs_map[kind])
        if not payload["features"]:
            raise ValueError(f"{kind} WFS G0 sample is empty; cannot claim source-data audit")
        layers[kind] = audit_layer(payload, raw, names[kind], uri, bbox, crs_map[kind])
    return {
        "schemaVersion": "1.0", "releaseChannel": CHANNEL,
        "isPublished": False, "seoIndexable": False,
        "routeCatalogueModified": False,
        "sourceName": "Euregio DIGIWAY official harmonized geodata",
        "sourceLanding": LANDING,
        "sourceCapabilitiesUrl": uri_caps,
        "sourceCapabilitiesSha256": sha256(raw_caps).hexdigest(),
        "retrievedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sourceLayerNamesAdvertised": all_layers,
        "bbox": list(bbox),
        "classes": {
            "FC1": "harmonized_physical_path_network_not_a_route",
            "FC2": "harmonized_hiking_route_not_a_physical_edge",
        },
        "sourceSample": layers,
        "acquisitionFallbacks": errors,
        "quality": {
            "gate": "G0", "sourceFeatureTypeNamesVerified": True,
            "canonicalEntitiesCreated": False, "officialSATReferenceCrosswalkVerified": False,
            "ferrataSubtypeValidated": False, "routeContinuityVerified": False,
            "routingAllowed": False, "safetyVerified": False,
            "publicationAllowed": False,
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--bbox", type=float, nargs=4, default=BBOX,
                        metavar=("WEST", "SOUTH", "EAST", "NORTH"))
    args = parser.parse_args()
    bbox = args.bbox
    validate_bbox(bbox)
    raw_caps, uri_caps, metadata_params, names, crs_map, all_layers, errors = get_capabilities()
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "original-digiway-wfs-capabilities.xml").write_bytes(raw_caps)
    fc_data = {}
    for kind in ("FC1", "FC2"):
        raw, result, uri, attempts = fetch_layer(names[kind], metadata_params, bbox, MAX_FEATURES, crs_map[kind])
        errors.extend({"configuration": kind, "error": v} for v in attempts)
        (args.out / f"original-{kind.lower()}-sample.geojson").write_bytes(raw)
        fc_data[kind] = raw, result, uri
    audit = build_audit(raw_caps, uri_caps, names, all_layers, fc_data, bbox, errors, crs_map)
    (args.out / "digiway-fc1-fc2-source-schema-audit-g0.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2, sort_keys=True) + "\n",
        encoding="utf-8")
    print(json.dumps({
        "advertised": names,
        "samples": {k: v["sourceFeatures"] for k, v in audit["sourceSample"].items()},
        "fields": {k: list(v["attributePresence"]) for k, v in audit["sourceSample"].items()},
    }, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as exc:
        sys.exit(str(exc))
