#!/usr/bin/env python3
"""Builds assets/semi_truck_spritesheet.png from the original sheet.

The original has no south-facing art: column 0 holds SW copies (rows 0, 3-6) and
NE copies (rows 1-2). This draws a proper front view for column 0 in every row, and
lines rows 1-6 up with row 0 so trucks don't jitter when they change state.
Same 1344x756, 8x7 layout, so it is a drop-in replacement.
"""
import os, random
import numpy as np
from PIL import Image, ImageDraw, ImageChops

HERE = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(HERE, '..', 'assets')
W, H, S = 168, 108, 8
src = Image.open(os.path.join(A, 'semi_truck_spritesheet_original.png')).convert('RGBA')

def frame(r, c): return src.crop((c*W, r*H, c*W+W, r*H+H))

INK = (18, 16, 24)
PAINT = {  # light, mid, dark, deep
    'red':    ((240, 98, 88), (214, 52, 48), (165, 36, 40), (112, 22, 32)),
    'blue':   ((110, 166, 232), (52, 108, 192), (36, 73, 142), (24, 46, 98)),
    'yellow': ((253, 232, 112), (240, 190, 44), (190, 136, 32), (130, 84, 24)),
    'green':  ((142, 231, 119), (62, 160, 68), (41, 121, 55), (24, 78, 42)),
}
CH, CHM, CHD = (226, 230, 238), (170, 178, 192), (104, 112, 130)
GLASS, GLASSH = (44, 56, 78), (92, 112, 140)

def front(paint, damaged=False, lights=False):
    L, M, D, X = PAINT[paint]
    im = Image.new('RGBA', (W*S, H*S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    cx = 83.5
    def sc(p): return [(x*S, y*S) for x, y in p]
    def poly(p, f, o=1.1):
        if o:
            q = sc(p); d.line(q+[q[0], q[1]], fill=INK, width=int(o*2*S), joint='curve')
        d.polygon(sc(p), fill=f)
    def box(x0, y0, x1, y1, f, r=0, o=1.1):
        if o: d.rounded_rectangle([(x0-o)*S, (y0-o)*S, (x1+o)*S, (y1+o)*S], (r+o)*S, fill=INK)
        d.rounded_rectangle([x0*S, y0*S, x1*S, y1*S], r*S, fill=f)
    def both(fn):
        fn(lambda x: x); fn(lambda x: 2*cx-x)
    def mbox(m, x0, y0, x1, y1, *a, **k):
        p, q = sorted((m(x0), m(x1))); box(p, y0, q, y1, *a, **k)
    # ground shadow, then wheels
    d.rounded_rectangle([53*S, 84*S, 114*S, 105*S], 4*S, fill=(10, 20, 20, 96))
    both(lambda m: mbox(m, 56, 88, 66, 103, (40, 42, 52), 2))
    both(lambda m: mbox(m, 58, 97, 59.4, 102, (74, 78, 92), 0, o=0))
    # stacks
    def stack(m):
        mbox(m, 59, 18, 62, 58, CHM, 1)
        mbox(m, 59.2, 18, 60.3, 58, CH, 0, o=0)
        poly([(m(58.6), 20), (m(56.6), 15.4), (m(59), 14.4), (m(62), 19)], CH, .9)
        mbox(m, 58.4, 34, 62.8, 58, CHM, 1); mbox(m, 59, 35, 60.4, 57, CH, 0, o=0)
        for y in range(36, 57, 3): mbox(m, 60.8, y, 62, y+1.2, CHD, 0, o=0)
    both(stack)
    # fuel tanks peeking out behind the fenders, mirrors
    both(lambda m: mbox(m, 55, 58, 64, 70, CHD, 2))
    both(lambda m: mbox(m, 52, 35, 55.4, 46, CHM, 1))
    both(lambda m: mbox(m, 52.6, 36, 53.8, 45, CH, 0, o=0))
    # cab
    poly([(66, 24), (101, 24), (104, 33), (104, 60), (63, 60), (63, 33)], D)
    poly([(67, 23), (100, 23), (103.4, 34), (63.6, 34)], M)
    poly([(68, 23.6), (99, 23.6), (100, 26.4), (67, 26.4)], L, 0)
    for x in (70, 76.5, 83.5, 90.5, 97): box(x-1.2, 28, x+1.2, 30.4, (250, 206, 110), .6, o=.8)
    box(64, 34.4, 103, 37.2, CH, 1); box(64, 36.2, 103, 37.2, CHM, .4, o=0)
    # windshield
    poly([(66, 39), (101, 39), (102, 50), (65, 50)], GLASS)
    poly([(67, 39.6), (76, 39.6), (71, 49.4), (66, 49.4)], GLASSH, 0)
    poly([(86, 39.6), (91, 39.6), (87, 49.4), (84.6, 49.4)], GLASSH, 0)
    box(82.9, 38.6, 84.1, 50, CHM, 0, o=.7)
    # fenders
    def fender(m):
        poly([(m(70), 60), (m(62), 61), (m(56.5), 66), (m(54.6), 74), (m(54.6), 87), (m(70), 87)], M)
        poly([(m(70), 60.6), (m(62.4), 61.6), (m(57.6), 66), (m(57), 68.6), (m(63), 65), (m(70), 64.6)], L, 0)
        poly([(m(54.8), 81), (m(70), 81), (m(70), 87), (m(54.8), 87)], D, 0)
        mbox(m, 57, 73, 65.4, 79, (255, 246, 190) if lights else CH, 1.4)
        mbox(m, 58, 74, 61.4, 76.4, (255, 255, 255), .8, o=0)
        mbox(m, 57.4, 80.8, 60.4, 83, (250, 170, 60), .6, o=.6)
    both(fender)
    # hood (top plane running down to the grille)
    poly([(68, 51), (99, 51), (97.6, 68), (69.4, 68)], M)
    poly([(69, 51.6), (74.6, 51.6), (74, 66), (70.2, 66)], L, 0)
    poly([(95, 51.6), (98.4, 51.6), (97, 66), (94, 66)], D, 0)
    d.line(sc([(83.5, 51), (83.5, 66)]), fill=X, width=int(1.1*S))
    # grille
    box(69.6, 65, 97.4, 89, CH, 3); box(70.6, 66, 72, 88, (248, 250, 255), .6, o=0)
    box(73, 68.4, 94, 88, (30, 32, 44), 1, o=.5)
    for x in np.arange(75.2, 94, 3.1): d.rectangle([x*S, 69*S, (x+1.1)*S, 87.6*S], fill=CHD)
    # bumper
    box(53.6, 88, 113.4, 97.4, CHM, 2)
    box(54.6, 88.6, 112.4, 91, CH, 1, o=0); box(54.6, 95.4, 112.4, 97.2, CHD, 1, o=0)
    box(78, 91.6, 89, 95, (236, 236, 226), .5, o=.6)
    if damaged:
        rnd = random.Random(7)
        for _ in range(26):
            x, y = rnd.uniform(57, 110), rnd.uniform(26, 94); r = rnd.uniform(.6, 2)
            if im.getpixel((int(x*S), int(y*S)))[3] < 250: continue
            d.ellipse([(x-r)*S, (y-r*.7)*S, (x+r)*S, (y+r*.7)*S], fill=rnd.choice([X, (52, 40, 44), (30, 28, 34)]))
        for pts in ([(92, 44), (87, 40)], [(92, 44), (99, 41)], [(92, 44), (96, 50)], [(92, 44), (86, 49)], [(92, 44), (100, 47)]):
            d.line(sc(pts), fill=(214, 226, 238), width=int(.7*S))
        d.polygon(sc([(98, 92), (108, 97.4), (94, 97.4)]), fill=(60, 64, 78))
    out = im.resize((W, H), Image.BOX)
    if lights:  # headlight bloom
        g = np.zeros((H, W, 4), np.uint8); yy, xx = np.mgrid[:H, :W]
        a = sum(np.clip(1-np.hypot((xx-x)/13, (yy-79)/9), 0, 1) for x in (61, 106))
        g[..., :3] = (255, 240, 140); g[..., 3] = np.clip(a*150, 0, 255)
        out.alpha_composite(Image.fromarray(g))
    return out

def extras(r):
    """Smoke / sparks from the north frame of row r (the stacks line up in both views)."""
    a, b = np.array(frame(r, 4)).astype(int), np.array(frame(0, 4)).astype(int)
    m = (a[..., 3] > 30) & (b[..., 3] < 30)
    if r == 2: m[26:] = False
    out = np.zeros((H, W, 4), np.uint8); out[m] = a[m]
    return Image.fromarray(out)

def offset(r, c):
    a = np.array(frame(0, c)).astype(float)[..., 3]; b = np.array(frame(r, c)).astype(float)[..., 3]
    a = a[30:, 20:150]; best = None
    for dy in range(-4, 5):
        for dx in range(-3, 4):
            e = np.abs(a - np.roll(b, (dy, dx), (0, 1))[30:, 20:150]).mean()
            if best is None or e < best[0]: best = (e, dx, dy)
    return best[1], best[2]

out = Image.new('RGBA', src.size, (0, 0, 0, 0))
for r in range(7):
    paint = ['red']*4 + ['blue', 'yellow', 'green']
    f = front(paint[r], damaged=r == 3, lights=r == 2)
    if r in (2, 3): f.alpha_composite(extras(r))
    out.paste(f, (0, r*H))
    for c in range(1, 8):
        dx, dy = offset(r, c) if r else (0, 0)
        out.paste(ImageChops.offset(frame(r, c), dx, dy), (c*W, r*H))
        if dx or dy: print('aligned row', r, 'col', c, (dx, dy))
out.save(os.path.join(A, 'semi_truck_spritesheet.png'))
