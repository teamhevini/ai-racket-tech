"""Web export of the Hevini Solution 1 (run by build.sh; needs Blender 5+).
  Blender -b "Solution 1 - white overgrip.blend" -P export.py -- OUTDIR DECALDIR
Writes racket.glb (frame, strings, grommets, artwork), grip-white.glb and grip-leather.glb, uncompressed.
The .blend is only read, never saved. Each heavy mesh is thinned out, then takes its smooth normals from the
original, so reflections stay clean. The wrap and leather grain are baked into small pictures. Those and the
artwork are saved next to the models, not inside them: the site's security policy blocks pictures packed in a model."""
import bpy, sys, os, math, numpy as np
from mathutils.bvhtree import BVHTree
OUT, DEC = sys.argv[sys.argv.index('--')+1:][:2]; os.makedirs(OUT, exist_ok=True)
D, sc = bpy.data, bpy.context.scene
D.objects['Turntable'].rotation_euler = (0, 0, 0)
for o in D.objects: o.hide_viewport = False
bpy.context.view_layer.update()
new = D.collections.new('Web'); sc.collection.children.link(new)

def verts(me): a = np.empty(len(me.vertices)*3); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def vnormals(me): a = np.empty(len(me.vertices)*3); me.vertices.foreach_get('normal', a); return a.reshape(-1, 3)
def corner_to_vert(me):   # custom normals live on face corners; one per vertex is enough here
    n = np.empty(len(me.loops)*3); me.corner_normals.foreach_get('vector', n); n = n.reshape(-1, 3)
    vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); out = np.zeros((len(me.vertices), 3)); out[vi] = n; return out
def tri_idx(me):
    me.calc_loop_triangles(); a = np.empty(len(me.loop_triangles)*3, int); me.loop_triangles.foreach_get('vertices', a); return a.reshape(-1, 3)
def obj(name, me, mat=None):
    o = D.objects.new(name, me); new.objects.link(o)
    if mat: me.materials.clear(); me.materials.append(mat)
    return o
def world_mesh(src):
    o = D.objects[src]; me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(o.matrix_world); return me
def apply(o, kind, **k):
    m = o.modifiers.new('m', kind)
    for a, b in k.items(): setattr(m, a, b)
    me = D.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me

class Source:      # nearest-point lookup on the original mesh
    def __init__(s, me):
        s.v, s.n, s.t = verts(me), corner_to_vert(me), tri_idx(me); s.bvh = BVHTree.FromPolygons(s.v.tolist(), s.t.tolist())
    def weights(s, pts):
        f = np.empty(len(pts), int); w = np.empty((len(pts), 3))
        for i, p in enumerate(pts):
            c, _, k, _ = s.bvh.find_nearest(p); a, b, d = s.v[s.t[k]]; c = np.array(c); e0, e1, e2 = b-a, d-a, c-a
            d00, d01, d11, d20, d21 = e0@e0, e0@e1, e1@e1, e2@e0, e2@e1; q = d00*d11-d01*d01 or 1e-30
            y, z = (d11*d20-d01*d21)/q, (d00*d21-d01*d20)/q; f[i] = k; w[i] = np.clip((1-y-z, y, z), 0, 1)
        return s.t[f], w/w.sum(1)[:, None]
def thin(name, src, tris, mat):
    me = world_mesh(src); S = Source(me); o = obj(name, me, mat); apply(o, 'TRIANGULATE')
    apply(o, 'DECIMATE', ratio=min(1, tris/len(o.data.polygons))); m = o.data
    idx, w = S.weights(verts(m)); n = (S.n[idx]*w[..., None]).sum(1); n /= np.linalg.norm(n, axis=1)[:, None]+1e-12
    m.shade_smooth(); m.normals_split_custom_set_from_vertices(n.tolist()); print(name, len(me.polygons), '->', len(m.polygons), 'tris'); return o, me, idx, w, n

def simple(name, color, rough):     # what the browser can draw: flat paint, texture, roughness
    m = D.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; return m, m.node_tree, b
paint, *_ = simple('paint', (.86, .86, .85), .44); plastic, *_ = simple('plastic', (.014, .014, .015), .42); string, *_ = simple('string', (.74, .73, .69), .3)
capface, *_ = simple('capface', (.78, .78, .765), .4)

# ── Racket ──
frame, hi, idx, w, n = thin('frame', 'Frame', 56000, paint)
parts = [frame, thin('bumper', 'Bumper and grommet strip', 16000, plastic)[0], thin('throat', 'Throat grommet strip', 3000, plastic)[0],
         thin('barrels', 'Grommet barrels', 7000, plastic)[0], thin('cap', 'Butt cap', 1600, plastic)[0]]
capo = obj('capface', world_mesh('Butt cap face'), capface)

def strings(name, src, step):       # the woven path, with fewer points and a six-sided section
    o = D.objects[src]; c = o.data.copy(); keep = [np.array([p.co[:] for p in s.points]) for s in c.splines]; c.splines.clear(); c.bevel_resolution = 1; c.use_fill_caps = False
    for P in keep:
        k = np.unique(np.r_[0, np.arange(1, len(P)-1, step), len(P)-2, len(P)-1]); s = c.splines.new('POLY'); s.points.add(len(k)-1); s.points.foreach_set('co', P[k].ravel()); s.use_smooth = True
    t = D.objects.new('tmp', c); new.objects.link(t); t.matrix_world = o.matrix_world; bpy.context.view_layer.update()
    me = D.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(o.matrix_world); D.objects.remove(t); me.shade_smooth(); print(name, len(me.polygons), 'quads'); return obj(name, me, string)
bed = strings('strings', 'Strings', 4); loops = strings('loops', 'String loops', 3)

# Soft contact shading, stored per vertex
for o in D.objects:
    if o.name not in new.objects: o.hide_render = True
for x in ('Grip natural leather', 'Grip natural leather tape'): D.objects[x].hide_render = False     # the shorter grip, so no shadow shows above its tape
sc.render.engine = 'CYCLES'; sc.cycles.samples = 200; sc.world.light_settings.distance = .03
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
for d in p.devices: d.use = d.type == 'METAL'
sc.cycles.device = 'GPU'
def select(*os_):
    bpy.ops.object.select_all(action='DESELECT')
    for o in os_: o.select_set(True)
    bpy.context.view_layer.objects.active = os_[-1]
def shade(o, k):
    a = o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a; select(o)
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); c = np.empty(len(a.data)*4); a.data.foreach_get('color', c); c = c.reshape(-1, 4); c[:, :3] = 1-k*(1-np.clip(c[:, :3], 0, 1)); c[:, 3] = 1; a.data.foreach_set('color', c.ravel())
shade(frame, .8)

# Artwork: the frame's own faces under each print, with the print's coordinates
V = verts(frame.data); T = tri_idx(frame.data)
def decal(name, attr, img):
    a = np.empty(len(hi.vertices)*3); hi.attributes[attr].data.foreach_get('vector', a); a = a.reshape(-1, 3)[:, :2]
    c = a[idx]; ok = (c < 5).all((1, 2)); uv = (c*w[..., None]).sum(1); t = T[ok[T].all(1)]; u = uv[t]
    t = t[(u.max(1) > 0).all(1) & (u.min(1) < 1).all(1) & (np.ptp(u, axis=1) < .4).all(1)]
    used, inv = np.unique(t, return_inverse=True); me = D.meshes.new(name); me.from_pydata((V[used]+n[used]*.00004).tolist(), [], inv.reshape(-1, 3).tolist())
    l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', uv[used][inv.ravel()].ravel()); me.shade_smooth(); me.normals_split_custom_set_from_vertices(n[used].tolist())
    print(name, len(t), 'tris'); return print_mat(obj(name, me), img)
def web(im, q): im.file_format = 'WEBP'; im.save(filepath=os.path.join(OUT, im.name+'.webp'), quality=q)
INK = {'hevini': ((8, 8, 9), 1024), 'solution_one': ((20, 171, 26), 1024), 'spec': ((44, 44, 45), 2048), 'mark': ((200, 16, 46), 512)}     # sRGB; green is PMS 355 C, red is the logo's #C8102E
def ink(img):                      # solid ink with the artwork as its opacity, so edges never fringe
    if 'ink_'+img in D.images: return D.images['ink_'+img]
    src = D.images.load(os.path.join(DEC, img+'.png')); src.colorspace_settings.name = 'Non-Color'; w, h = src.size; a = np.empty(w*h*4, np.float32); src.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    col, size = INK[img]; k = w//size; al = ((1-a[..., 0])*a[..., 3]).reshape(size, k, size, k).mean((1, 3)); px = np.empty((size, size, 4), np.float32); px[..., :3] = np.array(col)/255; px[..., 3] = al
    im = D.images.new('ink_'+img, size, size, alpha=True); im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(px.ravel()); web(im, 90); return im
def print_mat(o, img):
    ink(img); m, *_ = simple(o.name, (1, 1, 1), .46); o.data.materials.clear(); o.data.materials.append(m); return o
prints = [decal('print_hevini', 'd_hevini', 'hevini'), decal('print_solution', 'd_solution', 'solution_one'), decal('print_spec', 'd_spec', 'spec')]
# The throat mark sits on a flat face with too few points left, so it gets its own small patch on each side
bvh = BVHTree.FromPolygons(V.tolist(), T.tolist()); MZ, MW, G = ((1266-980)*68.58/997+.5)*.01, .02, 12     # same height and 2 cm canvas as MY and d_mark in build_racket.py
mv, mn, mu, mf = [], [], [], []
for s in (-1, 1):
    b0 = len(mv)
    for i in range(G+1):
        for j in range(G+1):
            u, v_ = j/G, i/G; co, no, k, _ = bvh.ray_cast(((u-.5)*MW*-s, s*.05, MZ+(v_-.5)*MW), (0, -s, 0)); mv.append(np.array(co)+[0, s*.00004, 0]); mn.append(n[T[k]].mean(0)); mu.append((u, v_))
    for i in range(G):
        for j in range(G): q = [b0+i*(G+1)+j, b0+i*(G+1)+j+1, b0+(i+1)*(G+1)+j+1, b0+(i+1)*(G+1)+j]; mf.append(q)
me = D.meshes.new('print_mark'); me.from_pydata([tuple(x) for x in mv], [], mf); me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(mu)[np.array(mf).ravel()].ravel()); me.shade_smooth(); me.normals_split_custom_set_from_vertices([tuple(x/np.linalg.norm(x)) for x in mn])
prints.append(print_mat(obj('print_mark', me), 'mark'))
cm = capo.data.copy(); a = np.empty(len(cm.vertices)*3); cm.attributes['d_mark'].data.foreach_get('vector', a); vi = np.empty(len(cm.loops), int); cm.loops.foreach_get('vertex_index', vi)
l = cm.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', a.reshape(-1, 3)[vi, :2].ravel()); cm.transform(__import__('mathutils').Matrix.Translation((0, 0, -.00005))); prints.append(print_mat(obj('print_cap', cm), 'mark'))

# ── Grips: a light tube with the wrap, seams and grain baked in ──
NP, NY = 560, 900                 # the grid the grips were built on (source/handle.py)
def grip(key, body, tape, tapecol, rough, size):
    src = D.objects[body]; me = world_mesh(body); P = verts(me).reshape(NY, NP, 3); si, sj = 5, 8; rows = np.unique(np.r_[np.arange(0, NY, si), NY-1]); cols = np.r_[np.arange(0, NP, sj), 0]; N = corner_to_vert(me).reshape(NY, NP, 3)
    L = P[rows][:, cols]; r, c = L.shape[:2]; i, j = np.meshgrid(np.arange(r-1), np.arange(c-1), indexing='ij'); q = np.stack([i*c+j, (i+1)*c+j, (i+1)*c+j+1, i*c+j+1], -1).reshape(-1, 4)
    lo = D.meshes.new('grip'); lo.from_pydata(L.reshape(-1, 3).tolist(), [], q.tolist()); lo.shade_smooth()
    uv = np.stack(np.meshgrid(rows/(NY-1), np.linspace(0, 1, c), indexing='ij')[::-1], -1).reshape(-1, 2); lo.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[q.ravel()].ravel())
    nn = L-L.mean(1, keepdims=True); nn[..., 2] = 0      # base normals: smooth round the handle, following the taper
    f = np.array([p.normal[:] for p in lo.polygons]).mean(0); lo.update(); first = np.array(lo.polygons[len(lo.polygons)//2].normal); ctr = np.array(lo.polygons[len(lo.polygons)//2].center)
    if first[:2]@(ctr[:2]-L.reshape(-1, 3)[:, :2].mean(0)) < 0: lo.flip_normals()
    vn = np.zeros((len(lo.vertices), 3)); lo.update(); vn = vnormals(lo).reshape(r, c, 3).copy(); s = vn[:, 0]+vn[:, -1]; vn[:, 0] = vn[:, -1] = s
    for _ in range(3): vn[1:-1] = (vn[:-2]+2*vn[1:-1]+vn[2:])/4     # the steps belong in the baked map, not here
    vn = vn.reshape(-1, 3); vn /= np.linalg.norm(vn, axis=1)[:, None]; lo.normals_split_custom_set_from_vertices(vn.tolist())
    o = obj('grip_'+key, lo); m, t, b = simple('grip_'+key, (1, 1, 1), rough); lo.materials.append(m)
    for x in D.objects: x.hide_render = True
    src.hide_render = o.hide_render = False; bk = sc.render.bake; bk.use_selected_to_active = True; bk.cage_extrusion = .0012; bk.max_ray_distance = .003; bk.margin = 8; bk.use_pass_direct = bk.use_pass_indirect = False; bk.use_pass_color = True
    sc.cycles.samples = 24
    for kind, sock in (('DIFFUSE', 'Base Color'), ('NORMAL', 'Normal')):
        im = D.images.new(f'{key}_{kind.lower()}', *size); 
        if kind == 'NORMAL': im.colorspace_settings.name = 'Non-Color'
        i = t.nodes.new('ShaderNodeTexImage'); i.image = im; t.nodes.active = i; select(src, o); bpy.ops.object.bake(type=kind); web(im, 82)
    tm, *_ = simple('tape_'+key, tapecol, .36); return [o, thin('tape_'+key, tape, 5000, tm)[0]]
white = grip('white', 'Grip white overgrip', 'Grip white overgrip tape', (.84, .84, .83), .58, (1024, 1024))
leather = grip('leather', 'Grip natural leather', 'Grip natural leather tape', (.011, .011, .012), .47, (1024, 1024))

def save(name, os_):
    for o in os_: o.hide_render = False
    select(*os_); bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name+'.glb'), use_selection=True, export_apply=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=False, export_animations=False, export_tangents=False)
    print('saved', name, os.path.getsize(os.path.join(OUT, name+'.glb'))//1024, 'KB')
save('racket', parts+[capo, bed, loops]+prints); save('grip-white', white); save('grip-leather', leather)
