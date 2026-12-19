#!/usr/bin/env python3
"""Draw the app icons and the social card. Run once by hand; the outputs are committed.

  python tools/make-art.py

Writes assets/img/icons/icon-192.png, icon-512.png and assets/img/og.png (1200x630).
The star is the same four-point star as the inline SVG favicon in game.html:
the 8-point outline on a #17365a rounded square.
Icons use only the standard library; the social card needs Pillow.
"""
import os
import struct
import sys
import zlib

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
ICON_DIR = os.path.join(ROOT, 'assets', 'img', 'icons')
OG_PATH = os.path.join(ROOT, 'assets', 'img', 'og.png')

BG = (0x17, 0x36, 0x5a)
STAR = (0xb5, 0xec, 0xf6)
STAR_POLY = [(32, 7), (37, 27), (57, 32), (37, 37), (32, 57), (27, 37), (7, 32), (27, 27)]
SS = 4  # supersampling grid per axis


def inside_poly(x, y, poly):
    hit = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            hit = not hit
        j = i
    return hit


def in_rounded(x, y, size, r):
    if r <= x <= size - r or r <= y <= size - r:
        return 0 <= x <= size and 0 <= y <= size
    cx = r if x < r else size - r
    cy = r if y < r else size - r
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def render_icon(size):
    scale = size / 64.0
    poly = [(x * scale, y * scale) for x, y in STAR_POLY]
    radius = 13 * scale
    rows = []
    for py in range(size):
        row = bytearray([0])  # PNG filter byte: none
        for px in range(size):
            # Coverage: fraction of sub-samples inside the rounded square and star.
            bg_hits = 0
            star_hits = 0
            for sy in range(SS):
                for sx in range(SS):
                    x = px + (sx + 0.5) / SS
                    y = py + (sy + 0.5) / SS
                    if in_rounded(x, y, size, radius):
                        bg_hits += 1
                        if inside_poly(x, y, poly):
                            star_hits += 1
            total = SS * SS
            if bg_hits == 0:
                row += bytes((0, 0, 0, 0))
                continue
            a = bg_hits / total
            s = star_hits / bg_hits  # share of the visible background covered by the star
            col = [round(BG[i] * (1 - s) + STAR[i] * s) for i in range(3)]
            row += bytes((col[0], col[1], col[2], round(a * 255)))
        rows.append(bytes(row))
    return rows


def png_bytes(width, height, rows):
    def chunk(tag, data):
        body = tag + data
        return struct.pack('>I', len(data)) + body + struct.pack('>I', zlib.crc32(body) & 0xffffffff)

    ihdr = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)  # 8-bit RGBA
    raw = b''.join(rows)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def write_icons():
    os.makedirs(ICON_DIR, exist_ok=True)
    for size in (192, 512):
        path = os.path.join(ICON_DIR, f'icon-{size}.png')
        with open(path, 'wb') as f:
            f.write(png_bytes(size, size, render_icon(size)))
        print('wrote', os.path.relpath(path, ROOT))


def write_og():
    from PIL import Image, ImageDraw, ImageFont

    W, H = 1200, 630
    img = Image.new('RGB', (W, H), (6, 13, 24))
    # Vertical gradient from the card blue to the page ground colour.
    top, bottom = (23, 54, 90), (6, 13, 24)
    grad = ImageDraw.Draw(img)
    for y in range(H):
        t = y / (H - 1)
        grad.line([(0, y), (W, y)], fill=tuple(round(top[i] * (1 - t) + bottom[i] * t) for i in range(3)))

    shot_path = os.path.join(ROOT, 'assets', 'img', 'screens', 'shot-dungeon.png')
    has_shot = os.path.exists(shot_path)

    # Star at 4x, downscaled for smooth edges: large on its own, smaller beside a screenshot.
    star_size = 120 if has_shot else 240
    big = Image.new('RGBA', (star_size * 4, star_size * 4), (0, 0, 0, 0))
    scale = star_size * 4 / 64.0
    ImageDraw.Draw(big).polygon([(x * scale, y * scale) for x, y in STAR_POLY], fill=STAR + (255,))
    big = big.resize((star_size, star_size), Image.LANCZOS)

    fonts_dir = 'C:/Windows/Fonts'
    def font(name, size):
        try:
            return ImageFont.truetype(os.path.join(fonts_dir, name), size)
        except OSError:
            return ImageFont.load_default()

    draw = ImageDraw.Draw(img)
    if has_shot:
        # Text block on the left, a real gameplay frame (nearest-neighbour, framed) on the right.
        img.paste(big, (70, 110), big)
        draw.text((70, 255), 'OPENDAWNSTAR', font=font('georgiab.ttf', 52), fill=(0xb5, 0xec, 0xf6))
        draw.text((72, 336), 'The Elder Scrolls Travels:', font=font('georgia.ttf', 32), fill=(0xdc, 0xec, 0xf2))
        draw.text((72, 376), 'Dawnstar', font=font('georgia.ttf', 32), fill=(0xdc, 0xec, 0xf2))
        draw.text((72, 436), 'Play it in your browser.', font=font('arial.ttf', 26), fill=(0x8a, 0xa6, 0xb8))
        draw.text((72, 470), 'Free and open source.', font=font('arial.ttf', 26), fill=(0x8a, 0xa6, 0xb8))
        draw.text((72, 550), '0x695.github.io/OpenDawnstar', font=font('arial.ttf', 24), fill=(0x5f, 0xd4, 0xe8))
        shot = Image.open(shot_path).convert('RGB')
        sh = 546
        shot = shot.resize((round(shot.width * sh / shot.height), sh), Image.NEAREST)
        x0, y0 = W - 60 - shot.width, (H - sh) // 2
        draw.rectangle((x0 - 4, y0 - 4, x0 + shot.width + 3, y0 + sh + 3), outline=(0x5f, 0xd4, 0xe8), width=2)
        img.paste(shot, (x0, y0))
    else:
        img.paste(big, (90, 195), big)
        draw.text((372, 232), 'OPENDAWNSTAR', font=font('georgiab.ttf', 70), fill=(0xb5, 0xec, 0xf6))
        draw.text((374, 318), 'The Elder Scrolls Travels: Dawnstar', font=font('georgia.ttf', 34), fill=(0xdc, 0xec, 0xf2))
        draw.text((374, 366), 'Play it in your browser. Free and open source.', font=font('arial.ttf', 28), fill=(0x8a, 0xa6, 0xb8))
        draw.text((374, 520), '0x695.github.io/OpenDawnstar', font=font('arial.ttf', 26), fill=(0x5f, 0xd4, 0xe8))

    img.save(OG_PATH, optimize=True)
    print('wrote', os.path.relpath(OG_PATH, ROOT))


if __name__ == '__main__':
    write_icons()
    write_og()
    sys.exit(0)
