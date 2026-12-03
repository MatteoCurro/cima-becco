#!/usr/bin/env python3
"""Stage exact Italian climbing-gym civic positions from a local ANNCSU archive.

This tool does not write the gym catalog or request remote services. The caller
provides the official raw ZIP and its checksum from a pinned release manifest,
plus the Italian municipalities CSV from Istat. Evidences need boundary review
and do not certify a gym entrance.
"""
import argparse
import collections
import csv
import hashlib
import io
import json
import re
import unicodedata
import zipfile


def fold(value):
    value = unicodedata.normalize("NFKD", value.casefold())
    value = "".join(c for c in value if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", value).strip()


def municipalities(path):
    raw = path.read_bytes()
    try:
        table = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        table = raw.decode("cp1252")
    out = collections.defaultdict(set)
    for row in csv.DictReader(io.StringIO(table), delimiter=";"):
        code = row["Codice Catastale del comune"]
        istat = row["Codice Comune formato alfanumerico"]
        if not (re.fullmatch(r"[A-Z]\d{3}", code) and re.fullmatch(r"\d{6}", istat)):
            continue
        for field in ("Denominazione (Italiana e straniera)", "Denominazione in italiano", "Denominazione altra lingua"):
            if row.get(field):
                out[fold(row[field])].add((istat, code))
    return out


def parse_civic(address):
    # A building note or CAP can follow the civic after a comma.
    text = address.split(",", 1)[0].strip()
    if re.search(r"\b(?:ingresso|senza numero|s\.?n\.?c\.?|localita|località)\b|[\u2013\u2014]", text, re.I):
        return None
    if re.search(r"\d[A-Za-z0-9/]*\s+(?:e|o|oppure)\s+\d", text, re.I):
        return None
    match = re.fullmatch(r"(.+?)\s+(\d+)(?:\s*[/]?\s*([A-Za-z0-9]+))?", text)
    if not match:
        return None
    street, number, suffix = match.groups()
    if len(fold(street)) < 3 or not any(c.isalpha() for c in street):
        return None
    return fold(street), str(int(number)), (suffix or "").upper()


def stage(gyms, comuni, file, verified_zip_sha, release, release_url, checked_on):
    expected = f"/data/rilasci/{release}/{release}.json"
    if not re.fullmatch(r"https://github\.com/anncsu-open/anncsu-viewer/blob/[0-9a-f]{40}" + re.escape(expected), release_url):
        raise ValueError("A commit-pinned ANNCSU release manifest is required")
    with file.open("rb") as fp:
        digest = hashlib.file_digest(fp, "sha256").hexdigest()
    if digest != verified_zip_sha:
        raise ValueError("ZIP checksum does not match the release manifest")
    targets = collections.defaultdict(list)
    skipped = {}
    for gym in gyms:
        id = gym["id"]
        if gym.get("position"):
            skipped[id] = "existing position preserved"
            continue
        town = comuni.get(fold(gym["city"]), ())
        civic = parse_civic(gym["address"])
        if not civic or len(town) != 1:
            skipped[id] = "ambiguous or incomplete municipality/civic"
            continue
        city, cadastral = next(iter(town))
        street, number, suffix = civic
        targets[(cadastral, number, suffix)].append((id, street, city, gym["address"]))
    rows = collections.defaultdict(list)
    if targets:
        patterns = [f"{c};(?:[^;\\r\\n]*;){{9}}0*{n};{re.escape(s)};[^\\r\\n]*" for c, n, s in targets]
        row_pattern = re.compile(("^(?:" + "|".join(patterns) + ")").encode(), re.M | re.I)
        with zipfile.ZipFile(file) as package:
            csvs = [x for x in package.namelist() if re.fullmatch(r"INDIR_ITA_\d{8}\.csv", x)]
            if len(csvs) != 1 or release.replace("-", "") not in csvs[0]:
                raise ValueError("Expected the original national address CSV from the selected release")
            with package.open(csvs[0]) as entries:
                header = entries.readline().rstrip(b"\r\n").split(b";")
                for index, name in [(0, "CODICE_COMUNE"), (4, "ODONIMO"), (8, "PROGRESSIVO_ACCESSO"), (10, "CIVICO"), (11, "ESPONENTE"), (15, "COORD_X_COMUNE"), (16, "COORD_Y_COMUNE"), (18, "METODO")]:
                    if header[index].decode() != name:
                        raise ValueError(f"Unexpected source schema at {index}: {name} required")
                # Chunking limits Python work to rows matching a target city and civic number.
                carry = b""
                while block := entries.read(2**20):
                    lines = carry + block
                    end = lines.rfind(b"\n")
                    if end < 0:
                        carry = lines
                        continue
                    for match in row_pattern.finditer(lines, 0, end + 1):
                        raw = match.group().decode("utf-8", errors="replace").split(";")
                        key = (raw[0], str(int(raw[10])), raw[11].upper())
                        for id, street, city, catalog_address in targets.get(key, ()):
                            if raw[1] == city and street in {fold(raw[i]) for i in [4, 6, 7]}:
                                rows[id].append(raw + [catalog_address])
                    carry = lines[end + 1:]
                if carry:
                    raise ValueError("Final CSV record is missing a newline; inspect it rather than silently dropping it")
    matched = {}
    for variants in targets.values():
        for id, _, _, _ in variants:
            options = rows[id]
            if len(options) != 1:
                skipped[id] = "no uniquely matching original civic"
                continue
            row = options[0]
            try:
                lng, lat = (float(row[i].replace(",", ".")) for i in [15, 16])
                method = int(row[18])
            except ValueError:
                skipped[id] = "official coordinates or survey method absent"
                continue
            if row[13] or row[14] or not (35 < lat < 48 and 6 < lng < 19 and 1 <= method <= 5 and row[8].isdigit()):
                skipped[id] = "non-standard civic or coordinates outside Italian extent"
                continue
            matched[id] = {
                "catalogAddress": row[-1],
                "officialCivic": {"municipalityIstat": row[1], "cadastralCode": row[0],
                                  "streetId": row[2], "street": row[4], "number": row[10],
                                  "suffix": row[11] or None, "specificity": row[12] or None},
                "position": {"lat": lat, "lng": lng, "provider": "anncsu", "precision": "address",
                             "source": release_url, "license": "CC BY 4.0", "release": release,
                             "accessId": row[8], "surveyMethod": method},
                "needsMunicipalBoundaryCheck": True,
            }
    return {"checkedOn": checked_on, "sourceZipSha256": digest, "byId": matched, "skipped": skipped}


def main():
    from pathlib import Path
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--gyms", type=Path, required=True)
    p.add_argument("--comuni", type=Path, required=True)
    p.add_argument("--archive", type=Path, required=True)
    p.add_argument("--sha256", required=True)
    p.add_argument("--release", required=True)
    p.add_argument("--release-manifest-url", required=True)
    p.add_argument("--checked-on", required=True)
    a = p.parse_args()
    gyms = json.loads(a.gyms.read_text(encoding="utf-8"))["gyms"]
    result = stage(gyms, municipalities(a.comuni), a.archive, a.sha256, a.release, a.release_manifest_url, a.checked_on)
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
