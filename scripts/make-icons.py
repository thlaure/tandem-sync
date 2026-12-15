"""Generate placeholder toolbar icons (two overlapping rings = 'tandem'). Stdlib only.

Usage: python3 scripts/make-icons.py
"""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src" / "icons"
BLUE = (37, 99, 235)
ORANGE = (234, 88, 12)
SS = 4  # supersampling factor for anti-aliasing


def ring_coverage(x: float, y: float, cx: float, cy: float, r: float, w: float) -> bool:
    d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
    return r - w / 2 <= d <= r + w / 2


def render(size: int) -> bytes:
    rows = []
    r, w = 0.27, 0.13  # radius and stroke, as fraction of size
    for py in range(size):
        row = bytearray([0])  # filter type 0
        for px in range(size):
            acc = [0.0, 0.0, 0.0, 0.0]
            for sy in range(SS):
                for sx in range(SS):
                    x = (px + (sx + 0.5) / SS) / size
                    y = (py + (sy + 0.5) / SS) / size
                    # Right ring drawn on top of left ring.
                    color = None
                    if ring_coverage(x, y, 0.36, 0.5, r, w):
                        color = BLUE
                    if ring_coverage(x, y, 0.64, 0.5, r, w):
                        color = ORANGE
                    if color:
                        acc[0] += color[0]
                        acc[1] += color[1]
                        acc[2] += color[2]
                        acc[3] += 1
            n = acc[3]
            if n:
                row += bytes([int(acc[0] / n), int(acc[1] / n), int(acc[2] / n), int(255 * n / SS**2)])
            else:
                row += bytes([0, 0, 0, 0])
        rows.append(bytes(row))
    return png(size, b"".join(rows))


def png(size: int, raw: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # 8-bit RGBA
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for s in (16, 32, 48, 128):
        (OUT / f"icon-{s}.png").write_bytes(render(s))
        print(f"wrote {OUT / f'icon-{s}.png'}")
