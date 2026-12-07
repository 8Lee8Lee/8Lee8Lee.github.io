"""Copy publicly readable Drive image links into the deployment artifact."""
import hashlib
import json
from pathlib import Path
import re
import struct
import urllib.parse
import urllib.request
import zlib

ROOT = Path(__file__).resolve().parents[1]
MIME_EXTENSIONS = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/svg+xml": "svg",
    "image/x-icon": "ico",
    "image/vnd.microsoft.icon": "ico",
}
MAX_BYTES = 5 * 1024 * 1024


def drive_file(value):
    if not isinstance(value, str):
        return None
    url = urllib.parse.urlsplit(value.strip())
    if url.scheme != "https" or url.hostname not in ("drive.google.com", "docs.google.com"):
        return None
    query = urllib.parse.parse_qs(url.query)
    path = re.search(r"/file/d/([\w-]+)", url.path)
    file_id = path.group(1) if path else query.get("id", [""])[0]
    if not re.fullmatch(r"[\w-]{10,}", file_id):
        return None
    return file_id, query.get("resourcekey", [""])[0]


def trim_rgba_png(png_bytes: bytes, pad: int = 4) -> bytes:
    """Trim outer transparent borders on 8-bit RGBA PNGs so logos align evenly."""
    if not png_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return png_bytes
    pos = 8
    ihdr = None
    idat_chunks = []
    other_chunks = []
    while pos < len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos:pos + 4])[0]
        ctype = png_bytes[pos + 4:pos + 8]
        cdata = png_bytes[pos + 8:pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            ihdr = cdata
        elif ctype == b"IDAT":
            idat_chunks.append(cdata)
        elif ctype == b"IEND":
            break
        elif ctype in (b"sRGB", b"gAMA", b"pHYs"):
            other_chunks.append((ctype, cdata))
    if not ihdr or not idat_chunks:
        return png_bytes
    w, h, bit_depth, color_type, comp, flt, interlace = struct.unpack(">IIBBBBB", ihdr)
    if bit_depth != 8 or color_type != 6 or comp != 0 or flt != 0 or interlace != 0:
        return png_bytes
    try:
        raw = zlib.decompress(b"".join(idat_chunks))
    except zlib.error:
        return png_bytes
    stride = w * 4
    if len(raw) != h * (stride + 1):
        return png_bytes

    def paeth(a: int, b: int, c: int) -> int:
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        if pa <= pb and pa <= pc:
            return a
        return b if pb <= pc else c

    rows = []
    prev = bytearray(stride)
    minx, miny, maxx, maxy = w, h, -1, -1
    idx = 0
    for y in range(h):
        ftype = raw[idx]
        idx += 1
        row = bytearray(raw[idx:idx + stride])
        idx += stride
        if ftype == 1:
            for x in range(4, stride):
                row[x] = (row[x] + row[x - 4]) & 0xFF
        elif ftype == 2:
            for x in range(stride):
                row[x] = (row[x] + prev[x]) & 0xFF
        elif ftype == 3:
            for x in range(stride):
                a = row[x - 4] if x >= 4 else 0
                row[x] = (row[x] + ((a + prev[x]) >> 1)) & 0xFF
        elif ftype == 4:
            for x in range(stride):
                a = row[x - 4] if x >= 4 else 0
                c = prev[x - 4] if x >= 4 else 0
                row[x] = (row[x] + paeth(a, prev[x], c)) & 0xFF
        for px in range(w):
            if row[px * 4 + 3] > 8:
                if px < minx:
                    minx = px
                if px > maxx:
                    maxx = px
                if y < miny:
                    miny = y
                if y > maxy:
                    maxy = y
        rows.append(row)
        prev = row

    if maxx < minx or maxy < miny:
        return png_bytes
    minx = max(0, minx - pad)
    miny = max(0, miny - pad)
    maxx = min(w - 1, maxx + pad)
    maxy = min(h - 1, maxy + pad)
    nw = maxx - minx + 1
    nh = maxy - miny + 1
    if nw == w and nh == h:
        return png_bytes

    def make_chunk(ctype: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", zlib.crc32(ctype + data) & 0xFFFFFFFF)

    new_ihdr = struct.pack(">IIBBBBB", nw, nh, 8, 6, 0, 0, 0)
    out_raw = bytearray()
    for y in range(miny, maxy + 1):
        out_raw.append(0)
        out_raw.extend(rows[y][minx * 4:(maxx + 1) * 4])
    compressed = zlib.compress(bytes(out_raw), 6)
    parts = [b"\x89PNG\r\n\x1a\n", make_chunk(b"IHDR", new_ihdr)]
    for ctype, cdata in other_chunks:
        parts.append(make_chunk(ctype, cdata))
    parts.append(make_chunk(b"IDAT", compressed))
    parts.append(make_chunk(b"IEND", b""))
    return b"".join(parts)


def download_drive_image(source, prefix, trim_logo=False):
    file_id, resourcekey = drive_file(source)
    query = {"export": "download", "id": file_id}
    if resourcekey:
        query["resourcekey"] = resourcekey
    request = urllib.request.Request(
        "https://drive.google.com/uc?" + urllib.parse.urlencode(query),
        headers={"User-Agent": "Junglemaker-Website/1.0"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        mime = response.headers.get("Content-Type", "").split(";")[0].lower()
        if mime not in MIME_EXTENSIONS:
            raise ValueError(f"{prefix}: Drive must return an image. Check public download access.")
        content = response.read(MAX_BYTES + 1)
    if not content or len(content) > MAX_BYTES:
        raise ValueError(f"{prefix}: use an image smaller than 5 MB.")
    extension = MIME_EXTENSIONS[mime]
    signature_ok = (
        (extension == "png" and content.startswith(b"\x89PNG\r\n\x1a\n"))
        or (extension == "jpg" and content.startswith(b"\xff\xd8\xff"))
        or (extension == "gif" and content.startswith((b"GIF87a", b"GIF89a")))
        or (extension == "webp" and content.startswith(b"RIFF") and content[8:12] == b"WEBP")
        or (extension == "ico" and content.startswith(b"\x00\x00\x01\x00"))
        or (extension == "svg" and b"<svg" in content[:4096].lower())
    )
    if not signature_ok:
        raise ValueError(f"{prefix}: the response does not match its image type.")
    if trim_logo and extension == "png":
        content = trim_rgba_png(content, pad=4)
    digest = hashlib.sha256(content).hexdigest()[:12]
    relative = f"assets/managed/{prefix}-{digest}.{extension}"
    destination = ROOT / relative
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(content)
    return {"source": source, "path": relative}


def iter_home_sources(home):
    for i, item in enumerate(home.get("heroImages", [])):
        if isinstance(item, str):
            yield f"hero-{i}", item, False
        elif isinstance(item, dict):
            if item.get("url"):
                yield f"hero-{i}", item["url"], False
            if item.get("mobileUrl"):
                yield f"hero-mobile-{i}", item["mobileUrl"], False
    for i, item in enumerate(home.get("partnerLogos", [])):
        url = item if isinstance(item, str) else item.get("url", "") if isinstance(item, dict) else ""
        if url:
            yield f"partner-{i}", url, True
    for i, item in enumerate(home.get("tierCards", [])):
        if isinstance(item, dict) and item.get("imageUrl"):
            yield f"tier-{item.get('tier', i + 1)}", item["imageUrl"], False


def main():
    config = json.loads((ROOT / "data/site-config.json").read_text(encoding="utf-8"))
    manifest = {"version": 1, "assets": {}, "urls": {}}
    downloaded = {}

    for slot in ("logo", "favicon", "homeHero", "ctaBackground"):
        source = config.get("images", {}).get(slot, {}).get("url", "")
        if drive_file(source):
            entry = download_drive_image(source, slot, trim_logo=(slot == "logo"))
            manifest["assets"][slot] = entry
            downloaded[source] = entry["path"]
            manifest["urls"][source] = entry["path"]

    home_path = ROOT / "data/home-config.json"
    if home_path.exists():
        home = json.loads(home_path.read_text(encoding="utf-8"))
        for prefix, source, is_logo in iter_home_sources(home):
            if not drive_file(source):
                continue
            if source in downloaded:
                manifest["urls"][source] = downloaded[source]
                continue
            entry = download_drive_image(source, prefix, trim_logo=is_logo)
            downloaded[source] = entry["path"]
            manifest["urls"][source] = entry["path"]

    (ROOT / "data/asset-manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Prepared {len(manifest['urls'])} Drive images. External image URLs remain external.")


if __name__ == "__main__":
    main()
