"""Pack the male CNS connectome into one gzip file the page can load. Writes public/fly.bin.gz.

Layout (little-endian): u32 header length, header JSON, then the sections listed in the header.
Edges are grouped by presynaptic neuron: degree, target gaps and synapse counts as LEB128 varints.

    python3 tools/pack.py graph.npz

graph.npz holds the signed matrix as CSR (data, indices, indptr; rows are postsynaptic, values are synapses * 0.275 mV)
and one array per neuron: bodies, types, soma_side, superclass, soma_x, soma_y, soma_z, hex1, hex2.
"""
import gzip, json, struct, sys
from pathlib import Path
import numpy as np, scipy.sparse as sp
from scipy.spatial import cKDTree

OUT = Path(__file__).parent.parent / "public/fly.bin.gz"
g = dict(np.load(sys.argv[1])); n = len(g["bodies"])
ty, side, sc = (g[k].astype(str) for k in ("types", "soma_side", "superclass"))
order = np.lexsort((np.nan_to_num(g["hex2"], nan=99), np.nan_to_num(g["hex1"], nan=99), side, ty))
W = sp.csr_matrix((g["data"], g["indices"], g["indptr"]), shape=(n, n))[order][:, order].tocsc()
W.sort_indices()
counts = np.rint(np.abs(W.data) / 0.275).astype(np.uint32)
pre = np.repeat(np.arange(n), np.diff(W.indptr))
sign = np.ones(n, np.int8); sign[pre[W.data < 0]] = -1
assert (np.sign(W.data) == sign[pre]).all(), "sign is not a property of the presynaptic neuron"

def varint(a):
    a = np.asarray(a, np.uint32); k = 1 + (a >= 1 << 7) + (a >= 1 << 14) + (a >= 1 << 21)
    out = np.zeros(k.sum(), np.uint8); at = np.cumsum(k) - k
    for i in range(4):
        m = k > i; out[at[m] + i] = ((a[m] >> (7 * i)) & 127) | ((k[m] > i + 1).astype(np.uint32) << 7)
    return out.tobytes()

gap = np.diff(W.indices.astype(np.int64), prepend=0)
first = W.indptr[:-1][np.diff(W.indptr) > 0]; gap[first] = W.indices[first]

# Positions: somas from the dataset. About 25k neurons, mostly sensory, have their cell body outside the
# imaged volume; those are drawn at the weighted centre of the neurons they connect to.
pos = np.stack([g["soma_x"], g["soma_y"], g["soma_z"]], 1)[order]; has = np.isfinite(pos).all(1)
rng = np.random.default_rng(1)
A = abs(W) + abs(W).T; w = A @ has.astype(float); est = (A @ np.where(has[:, None], pos, 0)) / np.maximum(w, 1)[:, None]
est[w == 0] = np.nanmedian(pos, 0)
pos = np.where(has[:, None], pos, est + rng.normal(0, 900, pos.shape))
near = cKDTree(pos[has]).query_ball_point(pos - [0, 2200, 0], 2600, return_length=True, workers=-1)
shade = np.clip(255 * np.exp(-near / np.percentile(near, 70)), 0, 255).astype(np.uint8)

names, tidx = np.unique(ty[order], return_inverse=True); classes, cidx = np.unique(sc[order], return_inverse=True)
sections = {
    "pos": np.clip(pos / 2.2, 0, 65535).astype("<u2").tobytes(), "shade": shade.tobytes(),
    "type": tidx.astype("<u2").tobytes(), "cls": cidx.astype(np.uint8).tobytes(),
    "side": np.select([side[order] == "L", side[order] == "R"], [1, 2], 0).astype(np.uint8).tobytes(),
    "sign": sign.tobytes(), "deg": varint(np.diff(W.indptr)), "gap": varint(gap), "syn": varint(counts)}
head = json.dumps({"n": n, "edges": int(W.nnz), "posScale": 2.2, "types": names.tolist(), "classes": classes.tolist(),
                   "soma": int(has.sum()), "sections": [[k, len(v)] for k, v in sections.items()]}).encode()
raw = struct.pack("<I", len(head)) + head + b"".join(sections.values())
OUT.write_bytes(gzip.compress(raw, 9, mtime=0))
print(n, W.nnz, "raw", len(raw), "gz", OUT.stat().st_size)
