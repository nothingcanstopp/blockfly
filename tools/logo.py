"""Draws the Blockfly mark from the packed fibres: .venv python tools/logo.py <out.png>"""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).parent.parent
def strands():
    b = gzip.open(ROOT / "public/strands.bin.gz").read(); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); at = 4 + n; d = {}
    kind = dict(nodes="<u2", cells="<u2", neuron="<u4", **{"from": "<u2"}, to="<u2", path="<u2")
    for k, s in h["sections"]: d[k] = np.frombuffer(b[at:at + s], kind.get(k, "u1")); at += s
    for k in ("nodes", "cells"): d[k] = d[k].reshape(-1, 3) / 3200 - [7, 7, 14]
    return d
SIGHT, MIND, BODY = np.array([[.10, .40, 1.]]), np.array([[1., .56, .12]]), np.array([[1., .17, .06]])
def tint(r):
    s = lambda a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((r - a) / (b - a), 0, 1))[:, None]
    return np.where(r[:, None] < 1, SIGHT + (MIND - SIGHT) * s(.15, .95), MIND + (BODY - MIND) * s(1.05, 1.9))

def draw(view, size=2000, every=1, thick=5, minlen=10, samples=420, lit=.3, trim=.21):
    d = strands(); rng = np.random.default_rng(4); off = np.concatenate([[0], np.cumsum(d["len"].astype(int))])
    P, T, C, S, F = [], [], [], [], []
    for i in range(0, len(d["from"]), every):
        L = int(d["len"][i])
        a, b = d["from"][i], d["to"][i]; eye = d["region"][a] == 0 and d["region"][b] == 0
        # eyes stay full and round, the middle is peeled down to its long bundles
        if L < (4 if eye else minlen): continue
        cut = .05 if eye else trim
        j = rng.normal(size=3); j *= .15 * rng.random() ** (1 / 3) / np.linalg.norm(j)
        c = np.vstack([[d["cells"][a]] * 3, d["nodes"][d["path"][off[i]:off[i] + L]] + j, [d["cells"][b]] * 3])
        u = np.linspace(cut, 1 - cut, samples) * (len(c) - 3.0001); g = u.astype(int); f = (u - g)[:, None]
        w = [(1 - f) ** 3 / 6, (4 - 6 * f ** 2 + 3 * f ** 3) / 6, (1 + 3 * f + 3 * f ** 2 - 3 * f ** 3) / 6, f ** 3 / 6]
        p = sum(c[g + k] * w[k] for k in range(4)); t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
        s = np.linspace(0, 1, samples); ra, rb = int(d["region"][a]), int(d["region"][b])
        P.append(p); T.append(t); C.append(ra + (rb - ra) * s.astype(float)); S.append(np.clip(np.minimum(s, 1 - s) * 3.2, .05, 1) ** 1.3 * (.3 + .7 * rng.random())); F.append(np.full(samples, rng.uniform(.5, 1.) if rng.random() < lit * min(1, L / 9) else 0.))
    P, T, C, S, F = np.vstack(P), np.vstack(T), np.concatenate(C), np.concatenate(S), np.concatenate(F)
    R, centre, scale = view(P); q = (P - centre) @ R.T; t = T @ R.T
    key = np.array([-.35, .75, .56]); key /= np.linalg.norm(key); hv = key + [0, 0, 1]; hv /= np.linalg.norm(hv)
    silk = np.clip(1 - (t @ hv) ** 2, 0, 1) ** 22 * 1.05 + np.sqrt(np.clip(1 - (t @ key) ** 2, 0, 1)) * .10
    depth = np.clip((q[:, 2] - np.percentile(q[:, 2], 2)) / np.ptp(np.percentile(q[:, 2], [2, 98])), 0, 1)
    col = tint(C) ** 1.35 * (silk * S * (.35 + .75 * depth))[:, None]; col += (silk ** 3 * S * depth)[:, None] * np.array([1, .9, .75]) * .22
    col = col * .55 + (tint(C) ** 1.25 + .05) * (F * S * (.12 + .88 * depth ** 1.4) * .78)[:, None]
    x = (size / 2 + q[:, 0] * scale * size).astype(int); y = (size / 2 - q[:, 1] * scale * size).astype(int)
    img = np.zeros((size, size, 3)); order = np.argsort(q[:, 2])
    r = thick // 2
    xs = np.concatenate([x[order] + dx for dx in (0,)]); ys = y[order]; co = col[order]
    for lo in range(0, len(order), 400000):
        sl = slice(lo, lo + 400000)
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                X, Y = xs[sl] + dx, ys[sl] + dy; ok = (X >= 0) & (Y >= 0) & (X < size) & (Y < size); img[Y[ok], X[ok]] = co[sl][ok]
    # cell bodies on the near side, a few of them firing
    e = (d["cells"] - centre) @ R.T; near = np.flatnonzero(e[:, 2] > np.percentile(e[:, 2], 62)); hue = tint(d["region"].astype(float)); pick = rng.choice(near[d["region"][near] < 2], 190, replace=False)
    for i in pick[np.argsort(e[pick, 2])]:
        X, Y = int(size / 2 + e[i, 0] * scale * size), int(size / 2 - e[i, 1] * scale * size); rad = rng.choice([4, 6, 9], p=[.6, .3, .1]); k = int(rad) + 1
        if not (k < X < size - k - 1 and k < Y < size - k - 1): continue
        yy, xx = np.mgrid[-k:k + 1, -k:k + 1]; m = np.clip(rad - np.hypot(xx, yy), 0, 1)[..., None]; box = img[Y - k:Y + k + 1, X - k:X + k + 1]
        box[:] = box * (1 - m) + m * (hue[i] * .55 + np.array([1., .86, .66]) * .45) * rng.uniform(.7, 2.2)
    return img

def front(P):
    a = np.radians(7); R = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    return R, np.array([0, .12, -1.]), 1 / 11.0

def finish(img, out=500, gain=2.15):
    n = img.shape[0]; k = n // out
    glow = sum(np.stack([gaussian_filter(img[::2, ::2, c], s) for c in range(3)], -1) * w for s, w in ((6, .14), (30, .10), (120, .13))).repeat(2, 0).repeat(2, 1)
    yy, xx = np.mgrid[0:n, 0:n] / n - .5; back = np.array([.0040, .0048, .0066]) + np.exp(-(xx ** 2 + yy ** 2) * 7)[..., None] * np.array([.006, .009, .016])
    c = img * gain + glow * gain + back; c = np.clip(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0, 1)
    c = c.reshape(out, k, out, k, 3).mean((1, 3)) ** (1 / 2.2)
    return Image.fromarray((c * 255 + .5).astype("uint8"))
if __name__ == "__main__": finish(draw(front)).save(sys.argv[1], optimize=True)
