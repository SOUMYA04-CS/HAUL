"""Fit yarifmx's full-resolution Volvo FMX GLB to HAUL. Requires NumPy and SciPy."""
from collections import defaultdict
from pathlib import Path
import gzip
import json
import struct
import sys

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

source = Path(sys.argv[1]).read_bytes()
size = struct.unpack_from('<I', source, 12)[0]
src = json.loads(source[20:20+size])
groups = defaultdict(list)


def read(index):
    a = src['accessors'][index]
    view = src['bufferViews'][a['bufferView']]
    start = 28 + size + view.get('byteOffset', 0) + a.get('byteOffset', 0)
    count = a['count'] * (3 if a['type'] == 'VEC3' else 1)
    return np.frombuffer(source, {5126: '<f4', 5125: '<u4'}[a['componentType']],
                         count, start).reshape(-1, 3)


def split(name, xyz, normals, faces):
    # Remap indices only. Never weld position duplicates across a hard edge.
    used, local = np.unique(faces.ravel(), return_inverse=True)
    groups[name].append((xyz[used], normals[used], local.reshape(-1, 3)))


def guards(v, normals, f):
    # The original contains six disconnected shells plus their return lips.
    # Identify islands by connectivity before fitting them to moving axles.
    _, ids = np.unique(v.round(4), axis=0, return_inverse=True)
    links = ids.ravel()[f]
    edges = coo_matrix((np.ones(links.size), (links.ravel(), links[:, [1, 2, 0]].ravel())))
    count, labels = connected_components(edges, directed=False)
    island = labels[links[:, 0]]
    for i in range(count):
        faces = f[island == i]
        if not len(faces):
            continue
        points = v[faces.ravel()]
        side = 1 if points[:, 0].mean() > 0 else -1
        axle = np.argmin(abs(points[:, 2].mean() - np.array([22.1, 32.1, 36.7]))) + 1
        name = 'guard' + str(axle) + ('R' if side > 0 else 'L')
        split(name, v, normals, faces)
    for name, pieces in groups.items():
        if not name.startswith('guard'):
            continue
        shell = max(pieces, key=lambda part: len(part[2]))[0]
        hi, lo = shell.max(axis=0), shell.min(axis=0)
        mid = (hi + lo) / 2
        for p, n, _ in pieces:
            p[:, 0] = np.sign(mid[0]) * .946 + (p[:, 0] - mid[0]) * .238
            p[:, 1] = 1.25 + (p[:, 1] - hi[1]) * .273
            z = (p[:, 2] - mid[2]) * .267
            p[:, 2] = np.sign(z) * np.interp(abs(z), [0, .34, .51, .57, .69], [0, .365, .555, .616, .69])
            n /= [.238, .273, .267]


roles = dict(paint=[20, 21, 22, 23], glass=[5, 6], alloy=[1, 27, 28],
             step=[8, 25, 33], frame=[13, 14, 15, 16, 17, 18, 19, 47, 48, 49],
             drl=[31], trim=[0, 4, 10, 11, 12, 29, 32, 36, 40])
assert len(src['meshes']) == 51
for i, mesh in enumerate(src['meshes']):
    primitive, = mesh['primitives']
    v = read(primitive['attributes']['POSITION'])[:, [0, 2, 1]].copy()
    normals = read(primitive['attributes']['NORMAL'])[:, [0, 2, 1]].copy()
    v[:, 0] -= 16.3
    v[:, 2] *= -1
    normals[:, 2] *= -1
    f = read(primitive['indices'])
    if i == 50:
        guards(v, normals, f)
        continue
    role = next((k for k, ids in roles.items() if i in ids), 'grille')
    if role == 'frame':
        v[:, 0] = (v[:, 0] + .1) * .252
        v[:, 1] *= .285
        v[:, 2] = np.interp(v[:, 2], [9, 17.5, 22.1, 32.1, 36.7, 40.61],
                            [0, 2.25, 3.49, 6.04, 7.48, 8.87])
        normals /= [.252, .285, .273]
    else:
        # A common transform across panels keeps matching edge vertices together.
        # Keep the source mirror and its fixed arms on the driver's right.
        # Extend the housing's trailing lip up to the step seal. The
        # lamp surfaces themselves are forward of this region.
        if i == 20:
            lip = np.clip((v[:, 2] - 10.28) / .50, 0, 1)
            v[:, 2] += lip * np.interp(v[:, 1], [2.7, 3.1, 4.5, 4.99, 5.08], [0, .054, .082, .12, 0])
        v[:, 0] *= .271
        v[:, 1] = np.interp(v[:, 1], [0, 2, 5, 7.55, 11.86, 13.25],
                            [0, .495, 1.351, 2.083, 3.34, 3.48])
        v[:, 2] = np.interp(v[:, 2], [8.94, 10.85, 12.55, 14.75, 16.44, 17.45],
                            [-.106, .382, .814, 1.48, 2.224, 2.467])
        normals /= [.271, .28, .287]
    if i in (1, 39):
        # Identify loose assemblies without welding normals or changing faces.
        _, ids = np.unique(v.round(5), axis=0, return_inverse=True)
        links = ids.ravel()[f]
        edges = coo_matrix((np.ones(links.size), (links.ravel(), links[:, [1, 2, 0]].ravel())))
        _, labels = connected_components(edges, directed=False)
        island = labels[links[:, 0]]
    if i == 39:
        # Separate the front mirror head from its fixed arms and the window trim.
        head = np.zeros(len(f), dtype=bool)
        for key in np.unique(island):
            points = v[f[island == key].ravel()]
            if points[:, 2].max() < .2 and points[:, 1].max() < 2.88:
                head[island == key] = True
        assert head.sum() == 1172
        split('frontMirror', v, normals, f[head])
        split('grille', v, normals, f[~head])
    elif i == 7:
        # One clear lens covers both the headlamp and amber indicator.
        split('head', v, normals, f)
    elif i in (1, 3):
        centers = v[f].mean(axis=1)
        turn = np.ones(len(f), bool)
        if i == 1:
            # Keep the chrome perimeter trim separate from the reflector bowls.
            sizes = np.bincount(island)[island]
            assert set(sizes) == {1128, 2416, 5128}
            turn = (sizes == 1128) & (v[f, 1].max(axis=1) > 1.10)
            split('reflector', v, normals, f[(sizes != 2416) & ~turn])
            split('alloy', v, normals, f[sizes == 2416])
        split('turnL', v, normals, f[turn & (centers[:, 0] < 0)])
        split('turnR', v, normals, f[turn & (centers[:, 0] >= 0)])
    elif i == 38:
        # Isolate the source left-hand-drive inserts from the interactive cockpit.
        # Identify the loose seat and steering components, retaining the
        # cab's inner shell, trim and fasteners on the exterior rig.
        edges = coo_matrix((np.ones(f.size), (f.ravel(), f[:, [1, 2, 0]].ravel())),
                           shape=(len(v), len(v)))
        _, labels = connected_components(edges, directed=False)
        ids = labels[f[:, 0]]
        inserts = np.zeros(len(f), dtype=bool)
        for key in np.unique(ids):
            points = v[f[ids == key].ravel()]
            if points[:, 2].min() > .25 and points[:, 1].max() < 2.4:
                inserts[ids == key] = True
        split('inserts', v, normals, f[inserts])
        split('grille', v, normals, f[~inserts])
    else:
        split(role, v, normals, f)

asset = dict(version='2.0', copyright='volvo fmx by yarifmx, CC BY 4.0. Fitted and rigged for HAUL.',
             extras=src['asset']['extras'])
model = dict(asset=asset, scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[],
             accessors=[], buffers=[], bufferViews=[], materials=[])
data = bytearray()


def add(key, item):
    model[key].append(item)
    return len(model[key])-1


def accessor(array, bounds=False):
    idx = array.dtype.kind == 'u'
    view = add('bufferViews', dict(buffer=0, byteOffset=len(data), byteLength=array.nbytes,
                                   target=34963 if idx else 34962))
    data.extend(array.tobytes())
    data.extend(bytes(-len(data) % 4))
    limits = dict(min=array.min(0).tolist(), max=array.max(0).tolist()) if bounds else {}
    kind = {2: 5123, 4: 5125}[array.itemsize] if idx else 5126
    return add('accessors', dict(bufferView=view, componentType=kind, count=len(array),
                                 type='SCALAR' if idx else 'VEC3', **limits))


colors = dict(paint=0xffb718, trim=0x232831, grille=0x14171b, alloy=0xb8c6ce, frame=0x454c54,
              glass=0x385469, head=0xbad5e8, reflector=0xc0cbd1, turnL=0xf58b1b, turnR=0xf58b1b, drl=0xcccfd1,
              guard=0x333b45, step=0x535b65, inserts=0x242831, frontMirror=0x191d23)
total = 0
for name, parts in groups.items():
    p = np.concatenate([part[0] for part in parts])
    n = np.concatenate([part[1] for part in parts])
    n /= np.maximum(1e-10, np.linalg.norm(n, axis=1, keepdims=True))
    indices, offset = [], 0
    for xyz, _, faces in parts:
        indices.append(faces + offset)
        offset += len(xyz)
    f = np.concatenate(indices).ravel().astype('<u2' if offset < 65536 else '<u4')
    total += len(f) // 3
    guard = name.startswith('guard')
    col = colors['guard' if guard else name]
    rgb = [(((col >> k) & 255) / 255)**2.2 for k in (16, 8, 0)]
    mat = add('materials', dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=rgb+[1])))
    attrs = dict(POSITION=accessor(p, True), NORMAL=accessor(n))
    primitive = dict(attributes=attrs, indices=accessor(f), material=mat)
    mesh = add('meshes', dict(name=name, primitives=[primitive]))
    z = [0, 3.49, 6.04, 7.48][int(name[5])] if guard else 0
    model['scenes'][0]['nodes'].append(add('nodes', dict(name=name, mesh=mesh, translation=[0, 0, z])))

assert total == 555856
model['buffers'].append(dict(byteLength=len(data)))
j = json.dumps(model, separators=(',', ':')).encode()
j += b' ' * (-len(j) % 4)
glb = struct.pack('<4sIIII', b'glTF', 2, 28+len(j)+len(data), len(j), 0x4E4F534A) + j
glb += struct.pack('<I4s', len(data), b'BIN\0') + data
packed = gzip.compress(glb, compresslevel=6, mtime=0)
Path('dist/fmx-full.glb.gz').write_bytes(packed)
print(total, 'triangles,', len(packed), 'bytes')
