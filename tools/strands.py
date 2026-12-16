"""Turn the strongest real connections into bundled fibres for drawing. Writes public/strands.bin.gz.

Which neurons are joined comes from the connectome. The route between two cell bodies does not: it is the cheapest
path through the inside of the brain, where shared paths get cheaper, so fibres gather into tracts.
Also stores one recorded reaction (looming on both eyes, 150 ms) so the page can play it before the model has loaded.

    node tools/record.mjs build/opening.json
    python3 tools/strands.py graph.npz build/opening.json
"""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np, scipy.sparse as sp, scipy.ndimage as nd
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree

ROOT = Path(__file__).parent.parent; OUT = Path(sys.argv[3]) if len(sys.argv) > 3 else ROOT / "public/strands.bin.gz"
g = dict(np.load(sys.argv[1])); n = len(g["bodies"]); rg = np.random.default_rng(3)
ty, side, sc = (g[k].astype(str) for k in ("types", "soma_side", "superclass"))
order = np.lexsort((np.nan_to_num(g["hex2"], nan=99), np.nan_to_num(g["hex1"], nan=99), side, ty))   # same order as pack.py
rank = np.empty(n, int); rank[order] = np.arange(n)
raw = np.stack([g["soma_x"], g["soma_y"], g["soma_z"]], 1); has = np.isfinite(raw).all(1)
P = (raw - [49240, 33000, 27000]) / 9000 * [1, -1, -1]
W = sp.csr_matrix((np.abs(g["data"]) / .275, g["indices"], g["indptr"]), shape=(n, n)).tocsc()       # column = presynaptic

# one recorded reaction
spikes = [order[np.array(f, int)] for f in json.load(open(sys.argv[2]))]
count = np.bincount(np.concatenate(spikes), minlength=n)

region = np.ones(n, np.uint8)                       # 0 sight, 1 brain, 2 body
region[np.char.startswith(sc, "ol_") | np.isin(sc, ["visual_projection", "visual_centrifugal"])] = 0
region[np.char.startswith(sc, "vnc_") | np.isin(sc, ["ascending_neuron", "descending_neuron", "sensory_ascending", "efferent_ascending"])] = 2

def choose(mask, k, boost):
    i = np.flatnonzero(mask & has); w = 1 + boost * np.minimum(count[i], 8); return rg.choice(i, min(k, len(i)), replace=False, p=w / w.sum())
src = np.concatenate([choose(np.isin(ty, ["DNp01", "LC4", "LPLC2"]), 999, 0), choose(sc == "ol_intrinsic", 7500, 2), choose(sc == "visual_projection", 4200, 1),
                      choose(sc == "cb_intrinsic", 9500, 1), choose(np.isin(sc, ["descending_neuron", "ascending_neuron"]), 2600, 1), choose(sc == "vnc_intrinsic", 5200, 1), choose(sc == "vnc_motor", 500, 1)])
src = np.unique(src); S, T = [], []
for i in src:
    a, z = W.indptr[i], W.indptr[i + 1]; tg, w = W.indices[a:z], W.data[a:z]; ok = has[tg] & (tg != i); tg, w = tg[ok], w[ok]
    if not len(tg): continue
    d = np.linalg.norm(P[tg] - P[i], axis=1); s = w * (.35 + np.minimum(d, 5)) * (1 + .6 * (count[tg] > 0))
    for j in tg[np.argsort(-s)[:2 if count[i] else 1]]: S.append(i); T.append(j)
S, T = np.array(S), np.array(T)

# inside of the brain: fill the shell of cell bodies, then scatter routing points through it
h = .28; lo = P[has].min(0) - 1.5; dim = np.ceil((P[has].max(0) + 1.5 - lo) / h).astype(int)
occ = np.zeros(dim, bool); v = ((P[has] - lo) / h).astype(int); dens = np.zeros(dim); np.add.at(dens, tuple(v.T), 1); occ = dens >= 2
solid = nd.binary_closing(occ, iterations=4); solid = nd.binary_fill_holes(solid)
for ax in range(3): solid |= np.stack([nd.binary_fill_holes(s) for s in np.moveaxis(nd.binary_closing(occ, iterations=2), ax, 0)]).transpose(*np.argsort([ax] + [x for x in range(3) if x != ax]))
deep = nd.distance_transform_edt(solid); cand = np.argwhere(solid & (deep >= 1.5)); rg.shuffle(cand)
pts = lo + (cand + rg.random(cand.shape)) * h; keep = []; tree_pts = np.zeros((0, 3))
for p in pts:
    if len(keep) == 0 or np.min(np.sum((tree_pts - p) ** 2, 1)) > .34 ** 2: keep.append(p); tree_pts = np.array(keep)
    if len(keep) >= 2600: break
N = tree_pts
brainN, cordN = N[N[:, 2] > -2.3], N[N[:, 2] < -3.4]
A = brainN[np.argsort(np.linalg.norm(brainN - [0, -2.0, -1.4], axis=1))[:6]].mean(0); B = cordN[np.argmax(cordN[:, 2])]; B = np.array([0, B[1], B[2]])
neck = np.array([A + (B - A) * t + [x, y, 0] for t in np.linspace(0, 1, 9) for x, y in ((-.16, 0), (.16, 0), (0, .12))]); N = np.vstack([N, neck]); K = len(N)
kt = cKDTree(N); d, j = kt.query(N, 11); r = np.repeat(np.arange(K), 10); c = j[:, 1:].ravel(); L = d[:, 1:].ravel()
m = L < 1.1; r, c, L = r[m], c[m], L[m]; e = np.minimum(r, c) * K + np.maximum(r, c); e, at = np.unique(e, return_index=True); r, c, L = e // K, e % K, L[at]
eid = {(int(x), int(y)): k for k, (x, y) in enumerate(zip(r, c))}
main = sp.csgraph.connected_components(sp.coo_matrix((L, (r, c)), (K, K)), False); big = np.argmax(np.bincount(main[1])); print("route points", K, "in main piece", (main[1] == big).mean().round(3))
good = np.flatnonzero(main[1] == big); gt = cKDTree(N[good]); sn, tn = good[gt.query(P[S])[1]], good[gt.query(P[T])[1]]
use = np.zeros(len(L)); paths = None
for it in range(6):
    cost = L ** 1.25 / (1 + use / 14) ** .42
    _, pre = dijkstra(sp.coo_matrix((cost, (r, c)), (K, K)).tocsr(), False, return_predecessors=True); new = np.zeros(len(L)); paths = []
    for a, z in zip(sn, tn):
        p = [z]
        while p[-1] != a: p.append(pre[a, p[-1]])
        p = p[::-1]; paths.append(p)
        for x, y in zip(p, p[1:]): new[eid[min(x, y), max(x, y)]] += 1
    use = .5 * use + .5 * new
ln = np.array([len(p) for p in paths]); print("fibres", len(S), "from", len(np.unique(S)), "neurons; mean route", ln.mean().round(1), "max", ln.max())

u = np.unique(np.concatenate([S, T])); extra = rg.choice(np.setdiff1d(np.flatnonzero(has), u), 52000 - len(u), replace=False) if len(u) < 52000 else np.zeros(0, int)
cells = np.concatenate([u, extra]); cid = np.full(n, -1); cid[cells] = np.arange(len(cells))
tree = cKDTree(P[has]); near = tree.query_ball_point(P[cells] + [0, .24, 0], .29, return_length=True, workers=-1); shade = np.clip(255 * np.exp(-near / np.percentile(near, 70)), 0, 255)
enc = lambda p: np.clip((p + [7, 7, 14]) * 3200, 0, 65535).astype("<u2").tobytes()
fr = [cid[s][cid[s] >= 0] for s in spikes]
sec = {"nodes": enc(N), "cells": enc(P[cells]), "neuron": rank[cells].astype("<u4").tobytes(), "region": region[cells].tobytes(), "shade": shade.astype(np.uint8).tobytes(),
       "from": cid[S].astype("<u2").tobytes(), "to": cid[T].astype("<u2").tobytes(), "len": ln.astype(np.uint8).tobytes(), "path": np.concatenate(paths).astype("<u2").tobytes(),
       "frameLen": np.array([len(f) for f in fr], "<u2").tobytes(), "frames": np.concatenate(fr).astype("<u2").tobytes()}
head = json.dumps({"giant": cid[np.flatnonzero(ty == "DNp01")].tolist(), "sections": [[k, len(v)] for k, v in sec.items()]}).encode()
out = OUT; out.write_bytes(gzip.compress(struct.pack("<I", len(head)) + head + b"".join(sec.values()), 9, mtime=0)); print("cells", len(cells), "spikes", sum(map(len, fr)), "file KB", out.stat().st_size // 1000)
