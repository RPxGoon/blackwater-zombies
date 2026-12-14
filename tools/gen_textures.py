#!/usr/bin/env python3
"""Bakes every texture Blackwater uses. All original, made from noise; no outside assets.
Writes tex/hi/*.webp (1024) and tex/lo/*.webp (512). Each surface gets
  <name>_c.webp  colour (sRGB)
  <name>_n.webp  normal map (OpenGL, +Y up)
  <name>_m.webp  R=ambient occlusion, G=roughness, B=metalness
Run: python3 tools/gen_textures.py   (takes a minute or two)
"""
import os, sys, numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tex')
N = 1024
rng = np.random.default_rng(1337)

# ---------- tileable building blocks ----------
def _freq(n):
    f = np.fft.fftfreq(n) * n
    fx, fy = np.meshgrid(f, f)
    return np.sqrt(fx * fx + fy * fy)

R = _freq(N)

def norm01(a):
    a = a - a.min(); m = a.max()
    return a / m if m > 0 else a

def noise(beta=2.0, lo=1.0, hi=None, seed=None, n=N):
    """Tileable fractal noise: white noise shaped by 1/f^beta in Fourier space."""
    g = np.random.default_rng(seed if seed is not None else rng.integers(1 << 30))
    w = g.standard_normal((n, n))
    r = R if n == N else _freq(n)
    amp = np.zeros_like(r)
    m = r >= lo
    if hi: m &= r <= hi
    amp[m] = r[m] ** (-beta / 2)
    return norm01(np.real(np.fft.ifft2(np.fft.fft2(w) * amp)))

def blur(a, s):
    """Tileable gaussian blur, s in pixels."""
    k = np.exp(-(R ** 2) * (2 * np.pi ** 2) * (s / N) ** 2)
    return np.real(np.fft.ifft2(np.fft.fft2(a) * k))

def ridged(seed, beta=2.0, lo=2):
    n = noise(beta, lo=lo, seed=seed)
    return 1 - np.abs(n * 2 - 1)

def voronoi(count, seed, jitter=1.0, grid=None):
    """Tileable F1, F2 and cell id. Points jittered on a grid when grid is given."""
    g = np.random.default_rng(seed)
    if grid:
        gx, gy = np.meshgrid(np.arange(grid), np.arange(grid))
        pts = np.stack([(gx.ravel() + 0.5 + (g.random(grid * grid) - 0.5) * jitter) / grid,
                        (gy.ravel() + 0.5 + (g.random(grid * grid) - 0.5) * jitter) / grid], 1)
    else:
        pts = g.random((count, 2))
    y, x = np.mgrid[0:N, 0:N] / N
    f1 = np.full((N, N), 9.0); f2 = np.full((N, N), 9.0); cid = np.zeros((N, N), np.int32)
    for i, (px, py) in enumerate(pts):
        dx = np.abs(x - px); dx = np.minimum(dx, 1 - dx)
        dy = np.abs(y - py); dy = np.minimum(dy, 1 - dy)
        d = np.sqrt(dx * dx + dy * dy)
        closer = d < f1
        f2 = np.where(closer, f1, np.minimum(f2, d))
        cid = np.where(closer, i, cid)
        f1 = np.where(closer, d, f1)
    return f1, f2, cid, len(pts)

def normal_from(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    nx, ny, nz = -dx, dy, np.ones_like(h)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5

def cavity(h, s=6, k=4.0):
    return np.clip(1 - np.clip((blur(h, s) - h) * k, 0, 1), 0, 1)

def lerp(a, b, t):
    if np.ndim(t) == 2 and max(np.ndim(a), np.ndim(b)) == 3: t = t[..., None]
    return a + (b - a) * t

def col(hexs):
    return np.array([int(hexs[i:i + 2], 16) / 255 for i in (0, 2, 4)])

def ramp(t, stops):
    """t 0..1 -> colour through a list of (pos, hex)."""
    out = np.zeros(t.shape + (3,))
    ps = [p for p, _ in stops]; cs = [col(c) for _, c in stops]
    for c in range(3):
        out[..., c] = np.interp(t, ps, [k[c] for k in cs])
    return out

def tint(rgb, amount):
    return np.clip(rgb * amount[..., None], 0, 1)

def sat(x): return np.clip(x, 0, 1)

def save(name, rgb, h, nstr, ao, rough, metal=None, alpha=None):
    full = lambda v: np.broadcast_to(np.asarray(v, float), (N, N))
    ao, rough = full(ao), full(rough)
    metal = full(0.0 if metal is None else metal)
    n = normal_from(h, nstr)
    orm = np.stack([sat(ao), sat(rough), sat(metal)], -1)
    for folder, size, q in (('hi', N, 86), ('lo', N // 2, 80)):
        d = os.path.join(OUT, folder); os.makedirs(d, exist_ok=True)
        def w(arr, suffix, mode='RGB', qq=q):
            im = Image.fromarray((sat(arr) * 255 + 0.5).astype(np.uint8), mode)
            if size != N: im = im.resize((size, size), Image.LANCZOS)
            im.save(os.path.join(d, f'{name}_{suffix}.webp'), quality=qq, method=6)
        c = sat(rgb)
        if alpha is not None:
            w(np.concatenate([c, sat(alpha)[..., None]], -1), 'c', 'RGBA')
        else:
            w(c, 'c')
        w(n, 'n', qq=q - 6)
        w(orm, 'm')
    print('baked', name, flush=True)

def grime(seed, scale=1.0):
    """Soft dirt patches 0..1, broken up at the edges."""
    big = noise(2.6, lo=1, seed=seed); brk = noise(1.2, lo=24, seed=seed + 7)
    return sat((big + (brk - 0.5) * 0.35 - 0.5) * 2.2 * scale) * 0.8

def drips(seed, density=0.004, length=180):
    """Vertical streaks running down (for walls)."""
    g = np.random.default_rng(seed)
    density *= 0.12
    a = (g.random((N, N)) < density).astype(float) * g.random((N, N)) * sat((noise(2.5, lo=1, seed=seed + 1) - 0.45) * 4)
    k = np.zeros((N, N)); k[:length, 0] = np.linspace(1, 0, length) ** 1.5
    a = np.real(np.fft.ifft2(np.fft.fft2(a) * np.fft.fft2(k)))
    return sat(blur(a, 3.5) * 9)

# ---------- surfaces ----------
def concrete():
    base = noise(1.8, lo=2, seed=1); fine = noise(1.0, lo=60, seed=2); speck = noise(0.2, lo=200, seed=3)
    pits = sat((speck - 0.82) * 8)
    cr = ridged(4, 2.2, 3); cracks = sat((cr - 0.965) * 30) * sat((noise(2.5, lo=1, seed=5) - 0.5) * 4)
    h = base * 0.35 + fine * 0.25 - pits * 0.35 - cracks * 0.5
    g = grime(6); st = drips(7, 0.002, 260)
    shade = 0.78 + base * 0.25 + fine * 0.12 - g * 0.3 - st * 0.18 - pits * 0.25 - cracks * 0.5
    rgb = tint(np.broadcast_to(col('8d8a83'), (N, N, 3)), shade)
    rgb = lerp(rgb, rgb * col('7a6a4f') * 1.3, g * 0.5)
    rough = 0.86 + fine * 0.1 - g * 0.15
    save('concrete', rgb, h, 3.0, cavity(h) * (1 - cracks * 0.5), rough)

def asphalt():
    base = noise(1.6, lo=2, seed=11); agg = noise(0.1, lo=150, seed=12); agg2 = noise(0.3, lo=90, seed=13)
    stones = sat((agg - 0.6) * 3)
    cr = ridged(14, 2.1, 2); cracks = sat((cr - 0.975) * 40) * sat((noise(2.4, lo=1, seed=15) - 0.45) * 3)
    oil = sat((noise(2.8, lo=1, seed=16) - 0.68) * 5)
    patch = sat((noise(3.0, lo=1, seed=17) - 0.7) * 10)
    h = agg2 * 0.4 + stones * 0.3 - cracks * 0.6
    shade = 0.55 + base * 0.2 + stones * 0.35 + agg2 * 0.1 - cracks * 0.5 - oil * 0.3 - patch * 0.15
    rgb = tint(np.broadcast_to(col('4a4a4c'), (N, N, 3)), shade)
    rough = 0.9 - oil * 0.55 - stones * 0.08
    save('asphalt', rgb, h, 3.5, cavity(h, 4), rough)

def brick():
    bw, rows = 4, 14
    y, x = np.mgrid[0:N, 0:N] / N
    r = np.floor(y * rows).astype(int)
    xo = (x * bw + (r % 2) * 0.5) % bw
    c = np.floor(xo).astype(int)
    fx = xo - c; fy = y * rows - r
    mw, mh = 0.045, 0.14
    edge = np.minimum(np.minimum(fx, 1 - fx) / mw, np.minimum(fy, 1 - fy) / mh)
    chip = noise(1.2, lo=30, seed=21)
    bev = sat(edge - 0.6 + (chip - 0.5) * 1.4)
    brickmask = sat(bev * 3)
    idn = (r * 7 + c * 13) % 97
    g = np.random.default_rng(22); var = g.random(97)[idn]; var2 = g.random(97)[(idn * 5) % 97]
    surf = noise(1.3, lo=20, seed=23)
    h = brickmask * (0.7 + surf * 0.3) - (1 - brickmask) * 0.1
    brickc = ramp(var, [(0, '6e2b1e'), (0.4, '8c3a25'), (0.75, 'a04a2e'), (1, '5a2a22')])
    brickc = tint(brickc, 0.75 + surf * 0.45 + var2 * 0.15)
    sooty = sat((noise(2.5, lo=1, seed=24) - 0.5) * 2)
    mortar = tint(np.broadcast_to(col('8a857b'), (N, N, 3)), 0.7 + noise(0.8, lo=80, seed=25) * 0.4)
    rgb = lerp(mortar, brickc, brickmask)
    rgb = tint(rgb, 1 - sooty * 0.45 - drips(26, 0.002, 300) * 0.25)
    rough = 0.8 + (1 - brickmask) * 0.12
    save('brick', rgb, h, 5.0, cavity(h, 5, 3) * (0.55 + brickmask * 0.45), rough)

def plaster():
    base = noise(2.0, lo=1, seed=31); fine = noise(1.2, lo=40, seed=32)
    peel = sat((noise(2.2, lo=2, seed=33) - 0.66) * 12)
    h = fine * 0.3 + (1 - peel) * 0.6
    paint = tint(np.broadcast_to(col('8f9a86'), (N, N, 3)), 0.85 + base * 0.2 + fine * 0.08)
    under = tint(np.broadcast_to(col('b5ab98'), (N, N, 3)), 0.7 + fine * 0.3)
    rgb = lerp(paint, under, peel)
    g = grime(34); d = drips(35, 0.003, 320)
    rgb = tint(rgb, 1 - g * 0.35 - d * 0.3)
    rgb = lerp(rgb, rgb * col('6b5a3e') * 1.4, g * 0.3)
    rough = 0.75 + peel * 0.15 + g * 0.1
    save('plaster', rgb, h, 3.0, cavity(h, 4, 2.5), rough)

def streak(a, length, axis):
    """Smear along one axis (tileable): turns noise into wood fibres."""
    k = np.zeros((N, N))
    if axis == 0: k[:length, 0] = 1 / length
    else: k[0, :length] = 1 / length
    return norm01(np.real(np.fft.ifft2(np.fft.fft2(a) * np.fft.fft2(k))))

def wood_grain(seed, lines, along, warp_amt=1.2):
    """Growth-ring lines running along axis `along` (0 = vertical, 1 = horizontal)."""
    y, x = np.mgrid[0:N, 0:N] / N
    across = x if along == 0 else y
    warp = noise(3.2, lo=1, seed=seed) * warp_amt + noise(2.4, lo=3, seed=seed + 1) * 0.25
    t = (across * lines + warp * lines * 0.12) % 1
    rings = sat(1 - np.abs(t - 0.5) * 2) ** 3            # thin dark late-wood bands
    fib = streak(np.random.default_rng(seed + 2).random((N, N)), 90, along)
    fib = sat((fib - 0.5) * 6 + 0.5)
    return rings, fib, warp

def wood_floor():
    planks = 6
    y, x = np.mgrid[0:N, 0:N] / N
    p = np.floor(x * planks).astype(int); fx = x * planks - p
    g = np.random.default_rng(41); off = g.random(planks)[p]; tone = g.random(planks)[p]
    fy = ((y + off) * 2) % 1
    rings, fib, warp = wood_grain(42, 40, 0)
    fine = noise(0.6, lo=120, seed=45)
    gap = sat(np.minimum(fx, 1 - fx) / 0.012) * sat(np.minimum(fy, 1 - fy) / 0.004)
    h = gap * (0.6 - rings * 0.08 + fib * 0.05)
    t = sat(0.55 + (tone - 0.5) * 0.5 - rings * 0.45 + (fib - 0.5) * 0.25)
    wood = ramp(t, [(0, '24140b'), (0.45, '57361f'), (0.8, '8a5c36'), (1, 'a8764a')])
    worn = grime(46)
    rgb = tint(wood, (0.55 + gap * 0.45) * (1 - worn * 0.3))
    rough = 0.55 + fine * 0.1 + worn * 0.25 + rings * 0.1
    save('woodfloor', rgb, h, 4.0, cavity(h, 3, 3), rough)

def wood_rough():
    rings, fib, warp = wood_grain(51, 26, 1, 1.6)
    knots_f1, _, _, _ = voronoi(5, 53)
    knots = sat(1 - knots_f1 * 22)
    weather = noise(2.2, lo=1, seed=55)
    split = sat((streak(np.random.default_rng(56).random((N, N)), 300, 1) - 0.62) * 12)
    h = fib * 0.35 - rings * 0.25 - knots * 0.3 - split * 0.5
    t = sat(0.55 - rings * 0.4 + (fib - 0.5) * 0.45 + (weather - 0.5) * 0.3 - knots * 0.5)
    wood = ramp(t, [(0, '2e2419'), (0.4, '5c4a37'), (0.75, '857055'), (1, 'a08c6c')])
    grey = tint(np.broadcast_to(col('7d7a72'), (N, N, 3)), 0.8 + fib * 0.3)
    rgb = lerp(wood, grey, sat(weather - 0.35) * 0.75)
    rgb = tint(rgb, 1 - split * 0.6)
    save('woodrough', rgb, h, 4.5, cavity(h, 3, 3), 0.82 + fib * 0.12)

def metal_painted_rust():
    base = noise(1.5, lo=2, seed=61); fine = noise(0.7, lo=80, seed=62)
    rustm = sat((noise(2.3, lo=2, seed=63) + fine * 0.25 - 0.62) * 6)
    chips = sat((noise(1.0, lo=40, seed=64) - 0.72) * 10)
    rust = sat(rustm + chips)
    streak = drips(65, 0.003, 350)
    h = fine * 0.2 + rust * 0.25 + noise(0.5, lo=200, seed=66) * rust * 0.3
    paint = tint(np.broadcast_to(col('3f5b4f'), (N, N, 3)), 0.8 + base * 0.25)
    rustc = ramp(noise(1.0, lo=30, seed=67), [(0, '3a1f10'), (0.5, '7a3a17'), (1, 'a05a26')])
    rgb = lerp(paint, rustc, rust)
    rgb = lerp(rgb, rgb * col('7a4020') * 1.6, streak * 0.6)
    rough = 0.45 + rust * 0.5 + fine * 0.05
    metal = 0.55 * (1 - rust)
    save('rustpaint', rgb, h, 3.0, cavity(h, 3, 3), rough, metal)

def corrugated():
    y, x = np.mgrid[0:N, 0:N] / N
    ribs = np.sin(x * np.pi * 2 * 16) * 0.5 + 0.5
    rust = sat((noise(2.2, lo=2, seed=71) + noise(0.6, lo=60, seed=72) * 0.3 - 0.58) * 5)
    streak = drips(73, 0.004, 400)
    h = ribs * 0.9 + rust * 0.05
    zinc = tint(np.broadcast_to(col('8f9396'), (N, N, 3)), 0.75 + noise(1.4, lo=4, seed=74) * 0.3)
    rustc = ramp(noise(1.0, lo=30, seed=75), [(0, '402010'), (0.6, '7e3e1a'), (1, '9c5a2c')])
    rgb = lerp(zinc, rustc, rust)
    rgb = lerp(rgb, rgb * col('5a3a22') * 1.5, streak * 0.7)
    save('corrugated', rgb, h, 6.0, 0.7 + ribs * 0.3, 0.45 + rust * 0.45, 0.75 * (1 - rust))

def tiles():
    t = 8
    y, x = np.mgrid[0:N, 0:N] / N
    fx = (x * t) % 1; fy = (y * t) % 1
    ix = np.floor(x * t).astype(int); iy = np.floor(y * t).astype(int)
    gw = 0.035
    edge = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) / gw
    tile = sat(edge - 0.3)
    g = np.random.default_rng(81); var = g.random((t, t))[iy, ix]
    broken = (g.random((t, t)) < 0.025)[iy, ix]
    cr = ridged(82, 2.0, 4); cracks = sat((cr - 0.985) * 60)
    grime_ = grime(83, 1.2)
    grout_dirt = (1 - tile)
    h = tile * 0.6 + noise(0.8, lo=60, seed=84) * 0.04 - cracks * 0.4 - broken * tile * 0.3
    tilec = tint(np.broadcast_to(col('c9cbc4'), (N, N, 3)), 0.86 + var * 0.1)
    groutc = np.broadcast_to(col('55524b'), (N, N, 3))
    rgb = lerp(groutc, tilec, tile)
    rgb = tint(rgb, 1 - grime_ * 0.4 - cracks * 0.6 - broken * 0.35)
    rgb = lerp(rgb, rgb * col('8a7a50') * 1.2, grime_ * 0.5)
    rough = 0.25 + (1 - tile) * 0.6 + grime_ * 0.35 + broken * 0.4
    save('tiles', rgb, h, 4.0, cavity(h, 3, 3), rough)

def dirt():
    base = noise(2.0, lo=1, seed=91); mid = noise(1.4, lo=10, seed=92); fine = noise(0.6, lo=100, seed=93)
    f1, _, _, _ = voronoi(0, 94, 1.0, grid=24)
    pebbles = sat(1 - f1 * 60) * sat((noise(1.0, lo=10, seed=95) - 0.4) * 3)
    wet = sat((base - 0.62) * 4)
    h = mid * 0.4 + fine * 0.3 + pebbles * 0.5 - wet * 0.2
    soil = ramp(sat(mid * 0.7 + fine * 0.3), [(0, '2c2219'), (0.5, '4a3a2a'), (1, '64513b')])
    stone = np.broadcast_to(col('6b6660'), (N, N, 3))
    rgb = lerp(soil, stone, pebbles * 0.8)
    rgb = tint(rgb, 1 - wet * 0.35)
    rough = 0.92 - wet * 0.5
    save('dirt', rgb, h, 4.0, cavity(h, 3, 3), rough)

def grass():
    base = noise(2.2, lo=1, seed=101)
    blades = noise(0.2, lo=180, seed=102)
    y, x = np.mgrid[0:N, 0:N]
    streaks = noise(0.6, lo=60, seed=103)
    dead = sat((noise(2.4, lo=2, seed=104) - 0.4) * 2)
    bare = sat((noise(2.5, lo=1, seed=105) - 0.66) * 6)
    h = blades * 0.6 + streaks * 0.3
    green = ramp(sat(blades * 0.7 + streaks * 0.3), [(0, '1d2414'), (0.6, '34401f'), (1, '4d5a2c')])
    straw = ramp(sat(blades), [(0, '3a3220'), (1, '7a6a42')])
    rgb = lerp(green, straw, dead * 0.75)
    soil = tint(np.broadcast_to(col('3a2e22'), (N, N, 3)), 0.8 + streaks * 0.3)
    rgb = lerp(rgb, soil, bare)
    save('grass', rgb, h, 3.0, cavity(h, 2, 3), 0.9)

def gravel():
    f1, f2, cid, n = voronoi(0, 111, 0.9, grid=40)
    g = np.random.default_rng(112); tone = g.random(n)[cid]
    stone = sat((f2 - f1) * 90)
    h = sat(stone) ** 0.6 * (0.6 + tone * 0.4)
    rgb = ramp(tone, [(0, '4f4b45'), (0.5, '6e6a62'), (1, '8f877a')])
    rgb = tint(rgb, 0.55 + h * 0.55)
    save('gravel', rgb, h, 7.0, cavity(h, 3, 4), 0.8 + (1 - stone) * 0.15)

def skin():
    base = noise(2.0, lo=2, seed=121); mid = noise(1.3, lo=12, seed=122); pores = noise(0.3, lo=220, seed=123)
    veins = sat((ridged(124, 1.9, 6) - 0.93) * 14) * sat((noise(2.2, lo=2, seed=125) - 0.35) * 3)
    bruise = sat((noise(2.4, lo=2, seed=126) - 0.58) * 4)
    wounds = sat((noise(1.8, lo=4, seed=127) - 0.8) * 8)
    h = mid * 0.3 + pores * 0.2 - wounds * 0.5 + veins * 0.15
    flesh = ramp(sat(base * 0.6 + mid * 0.4), [(0, '5d6352'), (0.5, '7e8370'), (1, '9a9883')])
    rgb = lerp(flesh, np.broadcast_to(col('3f3a4e'), (N, N, 3)), bruise * 0.55)
    rgb = lerp(rgb, np.broadcast_to(col('2f3a3c'), (N, N, 3)), veins * 0.6)
    rgb = lerp(rgb, np.broadcast_to(col('4a0d0a'), (N, N, 3)), wounds * 0.9)
    rgb = tint(rgb, 0.85 + pores * 0.2)
    rough = 0.55 + mid * 0.2 - wounds * 0.35
    save('skin', rgb, h, 3.0, cavity(h, 3, 3), rough)

def cloth():
    y, x = np.mgrid[0:N, 0:N]
    weave = (np.sin(x * np.pi * 2 / 8) * np.sin(y * np.pi * 2 / 8)) * 0.5 + 0.5
    fib = noise(0.5, lo=150, seed=131)
    dirt_ = grime(132, 1.3)
    blood = sat((noise(2.3, lo=2, seed=133) - 0.64) * 6)
    tears = sat((noise(1.6, lo=6, seed=134) - 0.82) * 10)
    h = weave * 0.3 + fib * 0.2 - tears * 0.6
    # light grey so the material colour tints it
    rgb = tint(np.broadcast_to(col('d8d6d0'), (N, N, 3)), 0.75 + weave * 0.15 + fib * 0.15)
    rgb = lerp(rgb, rgb * col('6b5a40') * 1.2, dirt_ * 0.6)
    rgb = lerp(rgb, np.broadcast_to(col('5a1210'), (N, N, 3)), blood * 0.85)
    rgb = tint(rgb, 1 - tears * 0.8)
    save('cloth', rgb, h, 2.5, cavity(h, 2, 3), 0.92)

def denim():
    y, x = np.mgrid[0:N, 0:N]
    twill = np.sin((x + y) * np.pi * 2 / 6) * 0.5 + 0.5
    fib = noise(0.5, lo=150, seed=141); fade = noise(2.2, lo=1, seed=142)
    dirt_ = grime(143, 1.2); blood = sat((noise(2.3, lo=2, seed=144) - 0.7) * 6)
    h = twill * 0.4 + fib * 0.2
    rgb = ramp(sat(twill * 0.4 + fib * 0.3 + fade * 0.3), [(0, 'b8bcc4'), (1, 'e6e8ec')])
    rgb = lerp(rgb, rgb * col('6b5a40') * 1.1, dirt_ * 0.6)
    rgb = lerp(rgb, np.broadcast_to(col('4a0f0c'), (N, N, 3)), blood * 0.8)
    save('denim', rgb, h, 2.5, cavity(h, 2, 3), 0.95)

def gunmetal():
    y, x = np.mgrid[0:N, 0:N] / N
    brushed = blur(np.random.default_rng(151).standard_normal((N, N)), 0.6)
    k = np.zeros((N, N)); k[0, :60] = 1 / 60
    brushed = np.real(np.fft.ifft2(np.fft.fft2(brushed) * np.fft.fft2(k)))
    brushed = norm01(brushed)
    wear = sat((noise(1.5, lo=6, seed=152) - 0.72) * 6)
    smudge = noise(2.2, lo=2, seed=153)
    h = brushed * 0.15
    rgb = tint(np.broadcast_to(col('2c2e31'), (N, N, 3)), 0.85 + brushed * 0.25)
    rgb = lerp(rgb, np.broadcast_to(col('8d9096'), (N, N, 3)), wear * 0.7)
    rough = 0.38 + smudge * 0.2 - wear * 0.15 + brushed * 0.08
    save('gunmetal', rgb, h, 1.5, np.ones((N, N)), rough, np.full((N, N), 0.9))

def polymer():
    stip = noise(0.2, lo=200, seed=161); wear = sat((noise(1.5, lo=5, seed=162) - 0.75) * 5)
    h = stip * 0.5
    rgb = tint(np.broadcast_to(col('26272a'), (N, N, 3)), 0.9 + stip * 0.2 + wear * 0.4)
    save('polymer', rgb, h, 2.5, cavity(h, 2, 3), 0.6 + stip * 0.15 - wear * 0.2)

def gunwood():
    rings, fib, warp = wood_grain(171, 18, 1, 2.2)
    fig = noise(1.4, lo=8, seed=173)
    h = fib * 0.08 - rings * 0.06
    t = sat(0.6 - rings * 0.5 + (fib - 0.5) * 0.25 + (fig - 0.5) * 0.3)
    rgb = ramp(t, [(0, '1f0d05'), (0.45, '4f240f'), (0.8, '7e3f1c'), (1, '9c5a2c')])
    save('gunwood', rgb, h, 1.5, np.ones((N, N)), 0.38 + fig * 0.12 + rings * 0.1)

def leather():
    f1, f2, _, _ = voronoi(0, 181, 0.9, grid=48)
    crease = sat((f2 - f1) * 60)
    wear = noise(2.0, lo=2, seed=182)
    h = crease * 0.4
    rgb = tint(np.broadcast_to(col('cfcac2'), (N, N, 3)), 0.7 + crease * 0.25 + wear * 0.1)
    save('leather', rgb, h, 3.0, cavity(h, 2, 3), 0.65 + (1 - crease) * 0.2)

def fabric_canvas():
    y, x = np.mgrid[0:N, 0:N]
    weave = (np.sin(x * np.pi * 2 / 5) * 0.5 + 0.5) * 0.5 + (np.sin(y * np.pi * 2 / 5) * 0.5 + 0.5) * 0.5
    dirt_ = grime(191, 1.0)
    h = weave * 0.4
    rgb = tint(np.broadcast_to(col('cfcac0'), (N, N, 3)), 0.78 + weave * 0.2)
    rgb = lerp(rgb, rgb * col('6b5a40') * 1.3, dirt_ * 0.5)
    save('canvas', rgb, h, 2.5, cavity(h, 2, 3), 0.95)

def sprites():
    """Alpha sprites: blood splats, bullet hole, smoke, flash, spark. Saved as plain RGBA webp."""
    d = os.path.join(OUT, 'fx'); os.makedirs(d, exist_ok=True)
    S = 256
    yy, xx = np.mgrid[0:S, 0:S] / S - 0.5
    rr = np.sqrt(xx * xx + yy * yy); ang = np.arctan2(yy, xx)
    def wr(name, rgb, a):
        im = np.concatenate([sat(rgb), sat(a)[..., None]], -1)
        Image.fromarray((im * 255).astype(np.uint8), 'RGBA').save(os.path.join(d, name + '.webp'), quality=90, method=6, exact=True)
    g = np.random.default_rng(201)
    for i in range(4):
        spikes = np.zeros_like(rr)
        for _ in range(14):
            a0 = g.random() * np.pi * 2; w = 0.05 + g.random() * 0.15; L = 0.18 + g.random() * 0.3
            da = np.abs((ang - a0 + np.pi) % (2 * np.pi) - np.pi)
            spikes = np.maximum(spikes, sat((L - rr) / L * 3) * sat(1 - da / w))
        drops = np.zeros_like(rr)
        for _ in range(18):
            cx, cy = (g.random(2) - 0.5) * 0.8; s = 0.01 + g.random() * 0.035
            drops = np.maximum(drops, sat((s - np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)) / s * 3))
        nz = g.random((S, S)); nz = Image.fromarray((nz * 255).astype(np.uint8)).resize((S, S))
        core = sat((0.16 + 0.05 * np.sin(ang * 5 + i) - rr) * 12)
        a = sat(np.maximum(np.maximum(core, spikes), drops))
        shade = 0.35 + 0.65 * sat(1 - rr * 2)
        rgb = np.stack([0.32 * shade + 0.05, 0.02 * shade, 0.02 * shade], -1)
        wr(f'blood{i}', rgb, a * 0.95)
    hole = sat((0.035 - rr) / 0.035 * 4)
    ring = sat((0.11 - rr) / 0.11) * (0.5 + 0.5 * np.sin(ang * 9) ** 2)
    rgb = np.stack([np.full_like(rr, 0.08)] * 3, -1)
    wr('hole', rgb, sat(hole + ring * 0.7))
    sm = np.zeros((S, S))
    for _ in range(26):
        cx, cy = (g.random(2) - 0.5) * 0.45; s = 0.12 + g.random() * 0.18
        sm += sat(1 - np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / s) ** 2
    sm = sat(sm / sm.max() * 1.4) * sat((0.5 - rr) * 4)
    wr('smoke', np.ones((S, S, 3)) * 0.85, sm)
    star = sat(1 - rr * 2.2) ** 2
    for k in range(5):
        da = np.abs((ang - k * np.pi * 2 / 5 + np.pi) % (2 * np.pi) - np.pi)
        star = np.maximum(star, sat(1 - da / 0.12) * sat(1 - rr * 2) ** 1.4)
    wr('flash', np.stack([np.ones_like(rr), 0.75 + 0.25 * sat(1 - rr * 3), 0.45 + 0.5 * sat(1 - rr * 4)], -1), star)
    glow = sat(1 - rr * 2) ** 3
    wr('glow', np.ones((S, S, 3)), glow)
    print('baked sprites', flush=True)

JOBS = dict(concrete=concrete, asphalt=asphalt, brick=brick, plaster=plaster, woodfloor=wood_floor, woodrough=wood_rough,
            rustpaint=metal_painted_rust, corrugated=corrugated, tiles=tiles, dirt=dirt, grass=grass, gravel=gravel,
            skin=skin, cloth=cloth, denim=denim, gunmetal=gunmetal, polymer=polymer, gunwood=gunwood, leather=leather,
            canvas=fabric_canvas, sprites=sprites)

if __name__ == '__main__':
    names = sys.argv[1:] or list(JOBS)
    for n in names: JOBS[n]()
