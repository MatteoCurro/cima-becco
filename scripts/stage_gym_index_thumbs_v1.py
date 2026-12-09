"""Stage lightweight gym list derivatives. Does not publish files or modify originals."""
import argparse
import hashlib
import io
import json
import re
from pathlib import Path

from PIL import Image, ImageOps

SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*", re.ASCII)
NAME = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*\.(?:webp|jpe?g|png)", re.ASCII)
WIDTH = 560


def build(plan, public, output):
    if plan.get("version") != 1 or not isinstance(plan.get("entries"), list):
        raise ValueError("Invalid gym media plan")
    public, output = public.resolve(strict=True), output.resolve()
    if output == public or output.is_relative_to(public) or output.exists():
        raise ValueError("Use a new staging folder outside the public directory")
    variants = {}
    seen = set()
    original_total = optimized_total = 0
    for entry in plan["entries"]:
        slug, name, url = (entry.get(k) for k in ("slug", "id", "url"))
        if not (isinstance(slug, str) and SLUG.fullmatch(slug)
                and isinstance(name, str) and NAME.fullmatch(name)
                and url == f"/media/gyms/{slug}/{name}"
                and url not in seen and name != "logo.webp"):
            raise ValueError(f"Invalid or duplicate gym photo: {entry!r}")
        seen.add(url)
        path = (public / url.lstrip("/")).resolve(strict=True)
        if not path.is_relative_to(public):
            raise ValueError(f"Photo escapes public directory: {url}")
        source = path.read_bytes()
        original_total += len(source)
        with Image.open(io.BytesIO(source)) as im:
            if getattr(im, "is_animated", False) or im.width <= WIDTH:
                optimized_total += len(source)
                continue
            im = ImageOps.exif_transpose(im)
            if im.width <= WIDTH:
                optimized_total += len(source)
                continue
            height = max(1, round(im.height * WIDTH / im.width))
            thumb = im.convert("RGBA" if "A" in im.getbands() else "RGB").resize(
                (WIDTH, height), Image.Resampling.LANCZOS)
            encoded = io.BytesIO()
            thumb.save(encoded, format="WEBP", quality=76, method=5)
        body = encoded.getvalue()
        if len(body) >= len(source) * 0.8:
            optimized_total += len(source)
            continue
        sha = hashlib.sha256(source).hexdigest()
        rel = Path("media", "gyms-thumbs", slug, f"{Path(name).stem}-{sha[:12]}-{WIDTH}.webp")
        target = output / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)
        variants[url] = {"url": "/" + rel.as_posix(), "width": WIDTH, "height": height,
                         "sourceSha256": sha, "sourceBytes": len(source), "bytes": len(body)}
        optimized_total += len(body)
    output.mkdir(parents=True, exist_ok=True)
    (output / "gym-index-thumbs-v1.json").write_text(json.dumps({
        "version": 1, "entries": variants,
        "stats": {"checked": len(seen), "derivatives": len(variants),
                  "originalBytes": original_total, "indexBytes": optimized_total}
    }, sort_keys=True) + "\n", encoding="utf-8")
    index = output / "data" / "atlas" / "gym-index-thumbs-v1.json"
    index.parent.mkdir(parents=True, exist_ok=True)
    index.write_text(json.dumps({"version": 1, "entries": {
        url: variant["url"] for url, variant in variants.items()
    }}, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--public", type=Path, required=True)
    p.add_argument("--plan", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args()
    build(json.loads(a.plan.read_text(encoding="utf-8")), a.public, a.out)
