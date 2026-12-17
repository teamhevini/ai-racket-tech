"""The flat front picture used on loading screens: Blender -b "<white overgrip>.blend" -P front.py -- OUT.png"""
import bpy, sys
sc = bpy.context.scene; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
for d in p.devices: d.use = d.type == 'METAL'
bpy.data.objects['Turntable'].rotation_euler = (0, 0, 0); bpy.data.objects['Backdrop'].hide_render = True; sc.camera = bpy.data.objects['Front']
sc.cycles.device = 'GPU'; sc.cycles.samples = 256; sc.render.film_transparent = True; r = sc.render; r.resolution_x, r.resolution_y, r.resolution_percentage = 1400, 2000, 100
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; sc.view_settings.exposure = .1; r.filepath = sys.argv[-1]; bpy.ops.render.render(write_still=True)
