"""Offline-only, pre-decode structural policy for a small JPEG allowlist.

This is not a JPEG decoder, metadata sanitizer or upload attestation.
"""
from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
import json
from pathlib import Path
import re
import sys
from typing import BinaryIO


MAX_BYTES = 10_000_000
MAX_PIXELS = 24_000_000
MAX_EDGE = 8192
_MAX_SEGMENTS = 1024
_MAX_SCANS = 64
_SOF = {0xC0: "baseline", 0xC2: "progressive"}
_AUX = {0xC4, 0xDB, 0xDD, 0xFE, *range(0xE0, 0xF0)}
# In scan data FF00 is a stuffed FF and FFD0..FFD7 are restart markers.
# Their entropy semantics are left to the actual decoder.
_SCAN_MARKER = re.compile(rb"\xff(?![\x00\xd0-\xd7])")


class PhotoPreflightError(ValueError):
    """Stable rejection reason; no untrusted names, bytes or metadata logged."""


@dataclass(frozen=True)
class JpegHeader:
    format: str
    coding: str
    width: int
    height: int
    components: int
    bytes: int


def inspect_jpeg(data: bytes | bytearray) -> JpegHeader:
    """Reject disallowed/truncated framing; do not decode or parse EXIF."""
    size = len(data)
    if size > MAX_BYTES:
        raise PhotoPreflightError("byte_limit")
    if not data.startswith(b"\xff\xd8"):
        raise PhotoPreflightError("jpeg_required")

    at = 2
    frame: JpegHeader | None = None
    ids: set[int] = set()
    scan_count = 0
    in_scan = False
    for _ in range(_MAX_SEGMENTS):
        if in_scan:
            match = _SCAN_MARKER.search(data, at)
            if match is None:
                raise PhotoPreflightError("truncated")
            if match.start() == at:
                raise PhotoPreflightError("empty_scan")
            at = match.start()
        if at >= size:
            raise PhotoPreflightError("truncated")
        if data[at] != 0xFF:
            raise PhotoPreflightError("marker_required")
        at += 1
        while at < size and data[at] == 0xFF:
            at += 1
        if at >= size:
            raise PhotoPreflightError("truncated")
        marker = data[at]
        at += 1
        in_scan = False
        if marker == 0xD9:
            if at != size:
                raise PhotoPreflightError("trailing_data")
            if frame is None or scan_count == 0:
                raise PhotoPreflightError("missing_frame_or_scan")
            return frame
        if marker not in _SOF and marker not in _AUX and marker != 0xDA:
            raise PhotoPreflightError("unsupported_marker")
        if at + 2 > size:
            raise PhotoPreflightError("truncated")
        length = int.from_bytes(data[at:at+2], "big")
        if length < 2:
            raise PhotoPreflightError("invalid_segment_length")
        end = at + length
        if end > size:
            raise PhotoPreflightError("truncated")
        p = at + 2
        if marker in _SOF:
            if frame is not None or length < 8:
                raise PhotoPreflightError("invalid_frame")
            precision, count = data[p], data[p+5]
            height = int.from_bytes(data[p+1:p+3], "big")
            width = int.from_bytes(data[p+3:p+5], "big")
            if precision != 8 or count not in (1, 3) or length != 8 + 3*count:
                raise PhotoPreflightError("unsupported_frame")
            if not width or not height or max(width,height) > MAX_EDGE or width*height > MAX_PIXELS:
                raise PhotoPreflightError("pixel_limit")
            ids = set(data[p+6:end:3])
            if len(ids) != count:
                raise PhotoPreflightError("invalid_frame")
            frame = JpegHeader("jpeg", _SOF[marker], width, height, count, size)
        elif marker == 0xDA:
            if frame is None or length < 6:
                raise PhotoPreflightError("invalid_scan")
            count = data[p]
            if not 1 <= count <= frame.components or length != 6 + 2*count:
                raise PhotoPreflightError("invalid_scan")
            selectors = set(data[p+1:end-3:2])
            if len(selectors) != count or not selectors <= ids:
                raise PhotoPreflightError("invalid_scan")
            if frame.coding == "baseline" and (scan_count or selectors != ids or data[end-3:end] != b"\x00\x3f\x00"):
                raise PhotoPreflightError("unsupported_baseline_scan")
            scan_count += 1
            if scan_count > _MAX_SCANS:
                raise PhotoPreflightError("scan_limit")
            in_scan = True
        at = end
    raise PhotoPreflightError("segment_limit")


def inspect_jpeg_stream(stream: BinaryIO) -> JpegHeader:
    """Read at most the cap plus a sentinel; don't trust a declared size."""
    data = bytearray()
    while len(data) <= MAX_BYTES:
        chunk = stream.read(min(65536, MAX_BYTES + 1 - len(data)))
        if not chunk:
            return inspect_jpeg(data)
        data.extend(chunk)
    raise PhotoPreflightError("byte_limit")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Offline JPEG preflight (no decode, writes or uploads)")
    parser.add_argument("file", type=Path)
    args = parser.parse_args(argv)
    try:
        if not args.file.is_file():
            raise OSError("not a file")
        with args.file.open("rb") as stream:
            header = inspect_jpeg_stream(stream)
        print(json.dumps({"preflight": "accepted", **asdict(header)}))
    except (OSError, PhotoPreflightError) as error:
        print(json.dumps({"preflight": "rejected", "reason":
              str(error) if isinstance(error, PhotoPreflightError) else "file_unreadable"}), file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
