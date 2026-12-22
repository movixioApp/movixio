"""Pixel icons that take the place of Lampa's (files/ mirrors its folder): the red letter on the dark ground.
The letter is MARK of icons.mjs, the lettering comes from the logo (tools/player-ui/pwa/logo.png).

Run: python make_png.py   (Pillow, numpy, opencv-python), then node widgets.mjs
tv/sisi.png is the «18+» sign of icons.mjs on the ground, drawn by a browser.
"""
import os
import re
import sys

import cv2
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'files')
sys.path.insert(0, os.path.join(HERE, '..', 'player-ui', 'pwa'))
from make_icons import scaled, wordmark  # noqa: E402

GROUND, RED = (9, 8, 13), (255, 59, 59)
SRC = open(os.path.join(HERE, 'icons.mjs'), encoding='utf-8').read()
MARK = ''.join(re.findall(r"'([^']*)'", re.search(r'export const MARK = (.*?);', SRC, re.S).group(1)))


def contours(d):
    """The path's outlines as points (M, V, H, L, C and their relative forms)."""
    out, pts, x, y = [], [], 0.0, 0.0
    for cmd, args in re.findall(r'([a-zA-Z])([^a-zA-Z]*)', d):
        n = [float(v) for v in re.findall(r'-?(?:\d+\.\d+|\.\d+|\d+)', args)]
        rel = cmd.islower()
        c = cmd.upper()
        if c == 'Z':
            out.append(pts)
            pts = []
        elif c in 'VH':
            for v in n:
                x, y = (x, v + y * rel) if c == 'V' else (v + x * rel, y)
                pts.append((x, y))
        elif c in 'ML':
            for i in range(0, len(n), 2):
                x, y = n[i] + x * rel, n[i + 1] + y * rel
                pts.append((x, y))
        elif c == 'C':
            for i in range(0, len(n), 6):
                p = [(n[i + k] + x * rel, n[i + k + 1] + y * rel) for k in (0, 2, 4)]
                for t in np.linspace(0, 1, 25)[1:]:
                    u = 1 - t
                    pts.append(tuple(u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * q + t ** 3 * e
                                     for a, b, q, e in zip((x, y), *p)))
                x, y = p[2]
        else:
            raise ValueError(cmd)
    return out


def mark(width):
    """The letter, `width` pixels wide, on nothing."""
    k = 16
    w, h = width * k, round(width * 105 / 125) * k
    a = np.zeros((h, w), np.uint8)
    cv2.fillPoly(a, [np.round(np.array(c) * (w / 125)).astype(np.int32) for c in contours(MARK)], 255)
    alpha = Image.fromarray(a).resize((width, h // k), Image.BOX)
    img = Image.new('RGBA', alpha.size, RED + (0,))
    img.putalpha(alpha)
    return img


def icon(size, part=0.58, round_=0.0):
    """The letter on the ground; round_ = the corner's radius in parts of the size (a favicon), 0 = full bleed."""
    img = Image.new('RGBA', (size, size), GROUND + (255,))
    m = mark(max(8, round(size * part)))
    img.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    if not round_:
        return img.convert('RGB')
    k = 8
    a = np.zeros((size * k, size * k), np.uint8)
    r = round(size * k * round_)
    e = size * k - 1
    cv2.rectangle(a, (r, 0), (e - r, e), 255, -1)
    cv2.rectangle(a, (0, r), (e, e - r), 255, -1)
    for x in (r, e - r):
        for y in (r, e - r):
            cv2.circle(a, (x, y), r, 255, -1)
    img.putalpha(Image.fromarray(a).resize((size, size), Image.BOX))
    return img


def splash(w, h, part):
    """The lettering over a soft red light (Lampa's start picture)."""
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.hypot((xx - w / 2) / (w * 0.42), (yy - h / 2) / (h * 0.62))
    glow = np.clip(1 - d, 0, 1)[..., None] ** 1.6 * 0.24
    base = np.array(GROUND) * (1 - glow) + np.array((232, 48, 56)) * glow
    noise = np.random.default_rng(1).uniform(-0.6, 0.6, base.shape)  # no bands in the dark
    img = Image.fromarray(np.clip(base + noise, 0, 255).astype(np.uint8)).convert('RGBA')
    word = scaled(WORD, round(w * part))
    img.alpha_composite(word, ((w - word.width) // 2, (h - word.height) // 2))
    return img.convert('RGB')


def save(img, path, **kw):
    path = os.path.join(OUT, path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if path.endswith('.png') and img.size[0] > 48:
        img = img.quantize(colors=96, method=Image.Quantize.FASTOCTREE if img.mode == 'RGBA' else Image.Quantize.MEDIANCUT,
                           dither=Image.Dither.NONE)
    img.save(path, optimize=True, **kw)


if __name__ == '__main__':
    WORD = wordmark(os.path.join(HERE, '..', 'player-ui', 'pwa', 'logo.png'))
    for n in (16, 32):
        save(icon(n, 0.74, 0.22), 'icons/favicon-%dx%d.png' % (n, n))
    icon(48, 0.7, 0.22).save(os.path.join(OUT, 'icons', 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)],
                             append_images=[icon(16, 0.74, 0.22), icon(32, 0.74, 0.22)])
    save(icon(180), 'icons/apple-touch-icon.png')
    save(icon(270, 0.5), 'icons/mstile-150x150.png')
    for n in (192, 384):
        save(icon(n), 'icons/android-chrome-%dx%d.png' % (n, n))
    for n in (48, 72, 96, 144, 192, 512):
        save(icon(n), 'img/icons/android/android-launchericon-%d-%d.png' % (n, n))
    for n in (16, 20, 29, 32, 40, 50, 57, 58, 60, 64, 76, 80, 87, 100, 114, 120, 128, 152, 167, 180, 256, 1024):
        save(icon(n), 'img/icons/ios/%d.png' % n)
    link = Image.new('RGBA', (1200, 630), GROUND + (255,))  # the picture of a link in a messenger
    word = scaled(WORD, 700)
    link.alpha_composite(word, ((1200 - word.width) // 2, (630 - word.height) // 2))
    save(link.convert('RGB'), 'og.png')
    splash(1920, 1080, 0.3).save(os.path.join(OUT, 'img', 'welcome.jpg'), quality=82, optimize=True, progressive=True)
    msx = Image.new('RGBA', (256, 256), (0, 0, 0, 0))
    big = mark(208)
    msx.alpha_composite(big, ((256 - big.width) // 2, (256 - big.height) // 2))
    save(msx, 'msx-logo.png')

    # the TV apps: widgets.mjs puts these where LG and Samsung look for them
    OUT = os.path.join(HERE, 'tv')
    for n in (80, 130):
        save(icon(n), 'icon-%d.png' % n)
    for name, size, width, ground in (('icon-512x423.png', (512, 423), 270, GROUND + (255,)),
                                      ('launch-fg.png', (1920, 1080), 460, RED + (0,))):
        img = Image.new('RGBA', size, ground)
        big = mark(width)
        img.alpha_composite(big, ((size[0] - big.width) // 2, (size[1] - big.height) // 2))
        save(img if ground[3] == 0 else img.convert('RGB'), name)
    save(Image.new('RGB', (1920, 1080), GROUND), 'launch-bg.png')
