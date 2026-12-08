#!/usr/bin/env python3
"""Stage reviewed institutional CAI contacts into a private preview, never in place."""
from argparse import ArgumentParser
from copy import deepcopy
from datetime import date
import json
from pathlib import Path
import re
from urllib.parse import urlsplit


def index(data):
    rows = data["entities"]
    result = {e["organizationId"]: e for e in rows}
    if len(result) != len(rows):
        raise ValueError("Duplicate organization IDs in catalogue")
    return result


def complete(row):
    lines = (row.get("headOffice") or {}).get("addressLines", [])
    contacts = row.get("contacts") or []
    return (len(lines) >= 2 and bool(lines[0].strip()) and bool(lines[-1].strip())
            and any(c["type"] == "email" and re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", c["value"].strip()) for c in contacts)
            and any(c["type"] == "telefono"
                    and 6 <= len(re.sub(r"[^0-9]", "", c["value"])) <= 15 for c in contacts))


def summary(base, dossiers):
    merged = index(base) | index(dossiers)
    return {"profiles": len(merged), "complete": sum(complete(e) for e in merged.values())}


def stage(base, dossiers, batch):
    if (batch.get("schemaVersion") != "CAI_PUBLIC_CONTACT_CANDIDATES_V1"
            or batch.get("reviewOnly") is not True or batch.get("publishableDataset") is not False):
        raise ValueError("Expected a reviewed, nonpublishable contact batch")
    if (base.get("schemaVersion") != "CAI_NATIONAL_SOURCE_PROFILES_V1"
            or dossiers.get("releaseChannel") != "CAI_ORGANIZATIONS_G1_G2" or dossiers.get("isPublished") is not True):
        raise ValueError("Unexpected CAI input catalogue")
    before = summary(base, dossiers)
    base, dossiers = deepcopy(base), deepcopy(dossiers)
    source, editorial = index(base), index(dossiers)
    changed, unchanged, seen = [], [], set()
    for item in batch["rows"]:
        oid = item.get("organizationId", "")
        code = re.fullmatch(r"org:cai:sezione:([0-9]{4,15})", oid)
        if not code or oid in seen or oid not in source or item.get("onlyWhenNoPublishedTelephone") is not True:
            raise ValueError(f"Unknown, duplicate or unguarded candidate: {oid}")
        seen.add(oid)
        gate, organization = ("G1/G2", editorial[oid]) if oid in editorial else ("G0", source[oid])
        if (organization["id"] != oid or organization["subtype"] != "cai_section"
                or organization["sourceIds"]["cai"] != {"tipo": "sezione", "codice": code[1]}):
            raise ValueError(f"Catalogue identity mismatch: {oid}")
        contact = item["contact"]
        parsed = urlsplit(contact["sourceUrl"])
        date.fromisoformat(contact["checkedAt"])
        if (set(contact) != {"type", "value", "sourceId", "sourceUrl", "checkedAt"}
                or contact["type"] != "telefono" or contact["sourceId"] != f"cai:sezione:{code[1]}"
                or not re.fullmatch(r"\+390[0-9]{6,11}", contact["value"])
                or parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
                or not item.get("scope", "").strip()):
            raise ValueError(f"Missing evidence or unsupported institutional landline: {oid}")
        contacts = organization.get("contacts") or []
        if any(c.get("type") == "telefono" for c in contacts):
            unchanged.append(oid)
            continue
        organization["contacts"] = [*contacts, contact.copy()]
        changed.append({"organizationId": oid, "dataset": gate})
    return base, dossiers, {"before": before, "after": summary(base, dossiers),
                             "added": changed, "skippedExistingPhones": unchanged}


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("public/data/atlas/cai-national-source-profiles-v1.json"))
    parser.add_argument("--editorial", type=Path, default=Path("public/data/atlas/cai-organizations-v1.json"))
    parser.add_argument("--batch", type=Path, required=True)
    parser.add_argument("--preview-directory", type=Path, help="Optional, new directory outside the repository")
    args = parser.parse_args()
    base, editorial, report = stage(*(json.loads(p.read_text(encoding="utf-8"))
                                      for p in (args.source, args.editorial, args.batch)))
    if args.preview_directory:
        preview = args.preview_directory.resolve()
        catalogue_dirs = (args.source.resolve().parent, args.editorial.resolve().parent)
        if preview.is_relative_to(Path.cwd()) or any(preview.is_relative_to(p) for p in catalogue_dirs):
            parser.error("Choose a private preview directory outside the repository and input directories")
        preview.mkdir(parents=False, exist_ok=False)
        for name, data in ((args.source.name, base), (args.editorial.name, editorial)):
            (preview / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
