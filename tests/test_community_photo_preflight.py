"""One offline matrix, synthetic pixels only. Pillow is the test encoder, not the preflight."""
from io import BytesIO
import unittest

from PIL import Image, ImageCms, ImageDraw, ImageOps

from scripts.community_photo_preflight import (
    MAX_BYTES, MAX_EDGE, MAX_PIXELS, PhotoPreflightError, inspect_jpeg, inspect_jpeg_stream,
)


def jpeg(image, **options):
    output = BytesIO()
    image.save(output, format="JPEG", **options)
    return output.getvalue()


def reported_size(photo, width, height):
    # Synthetic boundary header only; it is deliberately not a 24 MP raster.
    sof = photo.index(b"\xff\xc0")
    pixels = height.to_bytes(2, "big") + width.to_bytes(2, "big")
    return photo[:sof + 5] + pixels + photo[sof + 9:]


def pad_with_jpeg_comments(photo, wanted):
    remaining = wanted - len(photo)
    comments = []
    while remaining:
        size = min(remaining, 65537)
        if 0 < remaining - size < 4:
            size -= 4
        if size < 4:
            raise AssertionError("invalid fixture padding")
        comments.append(b"\xff\xfe" + (size - 2).to_bytes(2, "big") + b"\x00" * (size - 4))
        remaining -= size
    return photo[:2] + b"".join(comments) + photo[2:]


class CommunityPhotoPreflight(unittest.TestCase):
    def test_jpeg_boundaries_and_separate_pillow_derivative(self):
        image = Image.new("RGB", (72, 36), "blue")
        ImageDraw.Draw(image).rectangle((0, 0, 35, 35), fill="red")
        exif = Image.Exif()
        exif[274] = 6  # Rotate 90° clockwise.
        exif[36867] = "2026:01:01 12:00:00"
        exif[34853] = {1: "N", 2: (1.0, 0.0, 0.0), 3: "E", 4: (1.0, 0.0, 0.0)}
        icc = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
        made = jpeg(image, exif=exif, xmp=b'<x:xmpmeta xmlns:x="adobe:ns:meta/">synthetic</x:xmpmeta>',
                    icc_profile=icc, comment=b"synthetic-private-caption")
        caption = b"synthetic-iptc"
        iptc = bytes([0x1C, 0x02, 0x78]) + len(caption).to_bytes(2, "big") + caption
        irb = b"Photoshop 3.0\x00" + b"8BIM\x04\x04\x00\x00" + len(iptc).to_bytes(4, "big") + iptc
        original = made[:2] + b"\xff\xed" + (len(irb)+2).to_bytes(2, "big") + irb + made[2:]
        expected_bytes = 10_000_000
        # Freeze the proposed shared policy; do not silently inherit #274's 15 MB.
        self.assertEqual((MAX_BYTES, MAX_PIXELS, MAX_EDGE), (expected_bytes, 24_000_000, 8192))
        info = inspect_jpeg(original)
        self.assertEqual((info.format, info.coding, info.width, info.height), ("jpeg","baseline",72,36))
        self.assertEqual(inspect_jpeg(jpeg(image, progressive=True)).coding, "progressive")
        self.assertEqual(inspect_jpeg(jpeg(image.convert("L"))).components, 1)
        self.assertEqual(inspect_jpeg(reported_size(original,6000,4000)).width, 6000)
        exact = pad_with_jpeg_comments(original, expected_bytes)
        self.assertEqual(inspect_jpeg_stream(BytesIO(exact)).bytes, expected_bytes)

        failures = [
            ("jpeg_required", b"<svg/>"),
            ("jpeg_required", b"\x89PNG\r\n\x1a\n"),
            ("jpeg_required", b"RIFF\x00\x00\x00\x00WEBP"),
            ("jpeg_required", b"real image.jpg"),
            ("truncated", original[:5]),
            ("truncated", original[:-2]),
            ("trailing_data", original + b"extra bytes\xff\xd9"),
            ("trailing_data", original + original),
            ("unsupported_frame", jpeg(image.convert("CMYK"))),
            ("pixel_limit", reported_size(original,6001,4000)),
            ("pixel_limit", reported_size(original,8193,10)),
            ("byte_limit", exact + b"\x00"),
        ]
        for error, data in failures:
            with self.subTest(error=error):
                with self.assertRaisesRegex(PhotoPreflightError, "^" + error + "$"):
                    inspect_jpeg_stream(BytesIO(data))

        # Optional processor proof, kept in the fixture, never in preflight.
        with Image.open(BytesIO(original), formats=["JPEG"]) as decoded:
            decoded.load()
            self.assertTrue(decoded.getexif().get_ifd(34853))
            self.assertTrue({"exif","xmp","icc_profile","comment","photoshop"} <= decoded.info.keys())
            self.assertEqual(decoded.info["photoshop"][0x0404],iptc)
            oriented = ImageOps.exif_transpose(decoded).convert("RGB")
            clean = Image.new("RGB", oriented.size)
            clean.paste(oriented)
            derived = jpeg(clean, quality=85)
        header = inspect_jpeg(derived)
        self.assertEqual((header.width, header.height), (36,72))
        with Image.open(BytesIO(derived), formats=["JPEG"]) as verified:
            self.assertFalse(verified.getexif())
            self.assertFalse({"exif","xmp","icc_profile","comment","photoshop"} & verified.info.keys())
            a,b = verified.getpixel((12,10)),verified.getpixel((12,56))
            self.assertGreater(a[0], a[2])
            self.assertGreater(b[2], b[0])


if __name__ == "__main__":
    unittest.main()
