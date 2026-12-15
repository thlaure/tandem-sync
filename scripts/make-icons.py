"""Generate the extension icons: two interlocked rings ('tandem') on a dark square tile,
in the Tokyo Night palette used by the UI. Stdlib only.

Usage: python3 scripts/make-icons.py
"""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "src" / "icons"
TILE = (26, 27, 38)  # #1a1b26
BORDER = (65, 72, 104)  # #414868
BLUE = (122, 162, 247)  # #7aa2f7
MAGENTA = (187, 154, 247)  # #bb9af7
SS = 4  # supersampling factor for anti-aliasing


def on_ring(x: float, y: float, cx: float, r: float, w: float) -> bool:
    d = ((x - cx) ** 2 + (y - 0.5) ** 2) ** 0.5
    return r - w / 2 <= d <= r + w / 2


def in_tile(x: float, y: float, radius: float) -> bool:
    """Inside a square with rounded corners covering the whole canvas."""
    dx = max(radius - x, 0, x - (1 - radius))
    dy = max(radius - y, 0, y - (1 - radius))
    return dx * dx + dy * dy <= radius * radius


def color_at(x: float, y: float, size: int):
    if not in_tile(x, y, 0.18):
        return None
    # Thicker strokes on small sizes so the rings stay readable in the toolbar.
    r, w = (0.21, 0.13) if size <= 32 else (0.22, 0.1)
    left, right = 0.38, 0.62
    a_left = on_ring(x, y, left, r, w)
    a_right = on_ring(x, y, right, r, w)
    # Interlock: the right ring passes over the left one at the top, under it at the bottom.
    if a_left and a_right:
        return BLUE if y > 0.5 else MAGENTA
    if a_right:
        return MAGENTA
    if a_left:
        return BLUE
    border = 1.5 / size
    if not in_tile((x - border) / (1 - 2 * border), (y - border) / (1 - 2 * border), 0.18):
        return BORDER
    return TILE


def render(size: int) -> bytes:
    rows = []
    for py in range(size):
        row = bytearray([0])  # filter type 0
        for px in range(size):
            acc = [0.0, 0.0, 0.0, 0]
            for sy in range(SS):
                for sx in range(SS):
                    c = color_at((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, size)
                    if c:
                        acc[0] += c[0]
                        acc[1] += c[1]
                        acc[2] += c[2]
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
