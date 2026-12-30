"""Generate crisp anti-aliased TaskPulse PNG icons (16, 48, 128) with stdlib only."""

from __future__ import annotations

import math
from pathlib import Path
import struct
import zlib

ROOT = Path(__file__).resolve().parents[1]
ICON_DIR = ROOT / "icons"


def _png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack("!I", len(data)) + chunk_type + data + struct.pack("!I", crc)


def _write_png(path: Path, size: int, pixels: bytearray) -> None:
    raw = bytearray()
    stride = size * 4
    for y in range(size):
        raw.append(0)
        raw.extend(pixels[y * stride : (y + 1) * stride])
    ihdr = struct.pack("!IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + _png_chunk(b"IHDR", ihdr) + _png_chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + _png_chunk(b"IEND", b"")
    path.write_bytes(png)


def _dist_to_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    c1 = vx * wx + vy * wy
    if c1 <= 0:
        return math.hypot(px - ax, py - ay)
    c2 = vx * vx + vy * vy
    if c2 <= c1:
        return math.hypot(px - bx, py - by)
    t = c1 / c2
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


def render_icon(size: int) -> bytearray:
    buf = bytearray(size * size * 4)
    half = size * 0.5
    rad = size * 0.22  # rounded square corner radius
    edge = size * 0.44

    # Checkmark segments normalized to [0..1]
    p1 = (0.29 * size, 0.52 * size)
    p2 = (0.45 * size, 0.67 * size)
    p3 = (0.72 * size, 0.36 * size)
    stroke = max(1.4, size * 0.105)

    for y in range(size):
        for x in range(size):
            px, py = x + 0.5, y + 0.5
            # Rounded rect SDF
            qx = max(abs(px - half) - (edge - rad), 0.0)
            qy = max(abs(py - half) - (edge - rad), 0.0)
            sdf = math.hypot(qx, qy) - rad
            alpha = max(0.0, min(1.0, 0.5 - sdf))

            # Diagonal Electric Indigo -> Sky Blue gradient
            t = max(0.0, min(1.0, (px + py) / (2.0 * size)))
            r = 99 + (14 - 99) * t
            g = 102 + (165 - 102) * t
            b = 241 + (233 - 241) * t

            # Subtle inner dark ring pulse
            ring_d = abs(math.hypot(px - half, py - half) - size * 0.33)
            if ring_d < size * 0.025:
                mix = max(0.0, 1.0 - ring_d / (size * 0.025)) * 0.28
                r = r * (1 - mix) + 255 * mix
                g = g * (1 - mix) + 255 * mix
                b = b * (1 - mix) + 255 * mix

            # White checkmark overlay
            d1 = _dist_to_segment(px, py, p1[0], p1[1], p2[0], p2[1])
            d2 = _dist_to_segment(px, py, p2[0], p2[1], p3[0], p3[1])
            cd = min(d1, d2) - stroke * 0.5
            ca = max(0.0, min(1.0, 0.5 - cd))
            r = r * (1 - ca) + 255 * ca
            g = g * (1 - ca) + 255 * ca
            b = b * (1 - ca) + 255 * ca

            idx = (y * size + x) * 4
            buf[idx] = int(max(0, min(255, round(r))))
            buf[idx + 1] = int(max(0, min(255, round(g))))
            buf[idx + 2] = int(max(0, min(255, round(b))))
            buf[idx + 3] = int(max(0, min(255, round(alpha * 255))))
    return buf


def main() -> None:
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    for sz in (16, 48, 128):
        out = ICON_DIR / f"icon{sz}.png"
        _write_png(out, sz, render_icon(sz))
        print(f"Generated {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
