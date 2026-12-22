"""Icons of the home-screen app (iPhone/iPad: icon-180, the manifest: 192 and 512) from the Movixio logo (logo.png
next to this file: the lettering on a dark round). Full bleed, no transparency: iOS rounds the corners itself and turns
transparent pixels black; the lettering stays inside the middle 80% circle, so the 512 one is also "maskable".

Run: python make_icons.py  (writes the PNGs next to this file)
"""
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
BG = (9, 8, 13)  # the logo's ground (#09080D)


def wordmark(path):
    """The logo's lettering alone: transparent where the logo's ground was, its edges kept soft."""
    src = Image.open(path).convert('RGB')
    w, h = src.size
    px = src.load()
    xs, ys = [], []
    for y in range(h):
        for x in range(w):
            if max(px[x, y]) > 60:
                xs.append(x)
                ys.append(y)
    crop = src.crop((min(xs) - 3, min(ys) - 3, max(xs) + 4, max(ys) + 4))
    out = Image.new('RGBA', crop.size)
    cp = crop.load()
    op = out.load()
    for y in range(crop.size[1]):
        for x in range(crop.size[0]):
            r, g, b = cp[x, y]
            m = max(r, g, b)
            a = 0.0 if m < 22 else min(1.0, (m - 14) / 238.0)
            if a <= 0:
                op[x, y] = (0, 0, 0, 0)
                continue
            col = [min(255, max(0, round((c - (1 - a) * bc) / a))) for c, bc in zip((r, g, b), BG)]
            op[x, y] = (col[0], col[1], col[2], round(a * 255))
    return out


def icon(wm, size, part):
    """The lettering `part` of the icon's width, in the middle of the dark ground."""
    img = Image.new('RGBA', (size, size), BG + (255,))
    ww = round(size * part)
    wh = round(wm.size[1] * ww / wm.size[0])
    small = wm.convert('RGBa').resize((ww, wh), Image.LANCZOS).convert('RGBA')
    img.alpha_composite(small, ((size - ww) // 2, (size - wh) // 2))
    return img.convert('RGB')


def mark(wm):
    """The red "M" with the play sign alone (the TV header's logo): the lettering up to the first white letter."""
    px = wm.load()
    w, h = wm.size
    red = [x for x in range(w) for y in range(h)
           if px[x, y][3] > 128 and px[x, y][0] > 120 and px[x, y][0] - px[x, y][1] > 60]
    right = max(red)
    while right + 1 < w and any(px[right + 1, y][3] > 8 and px[right + 1, y][0] - px[right + 1, y][1] > 30 for y in range(h)):
        right += 1
    m = wm.crop((0, 0, right + 2, h))
    return m.crop(m.getbbox())


def scaled(img, width):
    height = round(img.size[1] * width / img.size[0])
    return img.convert('RGBa').resize((width, height), Image.LANCZOS).convert('RGBA')


if __name__ == '__main__':
    WM = wordmark(os.path.join(HERE, 'logo.png'))
    for s, part in ((180, 0.78), (192, 0.76), (512, 0.76)):
        out = os.path.join(HERE, 'icon-%d.png' % s)
        icon(WM, s, part).save(out, optimize=True)
        print(out, os.path.getsize(out))
    # the apps' loading screen and header (dl-sw.js BRAND_CSS): transparent, over the app's dark ground
    for name, img in (('wordmark.png', scaled(WM, 960)), ('mark.png', scaled(mark(WM), 160))):
        out = os.path.join(HERE, name)
        # 96 colours with their transparency: 124 KB -> 16 KB for the lettering, no visible change
        img.quantize(colors=96, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(out, optimize=True)
        print(out, img.size, os.path.getsize(out))
