# The maps pack's shaded relief (plan P7.4), converted once from NASA's Blue
# Marble shaded relief and bathymetry (NASA Earth Observatory, open data, its
# citation kept in THIRD_PARTY_NOTICES.md): the 4096 x 4096 Web Mercator
# picture of the npm package @freetiler/nasa-bluemarble, its relief alone kept
# (the brightness less its blur, so the colours of land and sea fall away and
# the slopes stay), laid out as longitude by latitude from 85 N to 85 S at
# 1024 x 512, eight bits a pixel, into plugins/maps/relief-1024.json.
#
#   python scripts/packs/maps_relief.py
#
import base64, io, json, math, os, tarfile, urllib.request
import numpy as np
from PIL import Image, ImageFilter

URL = 'https://registry.npmjs.org/@freetiler/nasa-bluemarble/-/nasa-bluemarble-1.0.17.tgz'
OUT = os.path.join(os.path.dirname(__file__), '../../plugins/maps/relief-1024.json')
W, H, NORTH = 1024, 512, 85.0

with urllib.request.urlopen(URL) as r:
    with tarfile.open(fileobj=io.BytesIO(r.read()), mode='r:gz') as tar:
        planet = Image.open(io.BytesIO(tar.extractfile('package/planet.jpeg').read())).convert('L')

size = planet.size[0]
# the relief: brightness over its blur, mid grey where the ground is flat
light = np.asarray(planet, dtype=np.float32) + 8
blur = np.asarray(planet.filter(ImageFilter.GaussianBlur(radius=size / 340)), dtype=np.float32) + 8
relief = np.clip(128 * (light / blur) ** 1.6, 0, 255)
# averaged down to the width kept before it is laid out, so the fine slopes blend and do not flicker
relief = np.asarray(Image.fromarray(relief.astype(np.uint8)).resize((W, W), Image.BOX), dtype=np.float32)
size = W
# Web Mercator to longitude by latitude: each output row read from the row of its latitude
lat = NORTH - (np.arange(H) + 0.5) * (2 * NORTH / H)
y = np.log(np.tan(np.pi / 4 + np.radians(lat) / 2))
rows = np.clip(((1 - y / np.pi) / 2 * size).astype(int), 0, size - 1)
cols = np.clip(((np.arange(W) + 0.5) / W * size).astype(int), 0, size - 1)
out = relief[rows][:, cols].astype(np.uint8)

json.dump({
    'source': 'NASA Blue Marble shaded relief and bathymetry (NASA Earth Observatory, open data), relief kept, 8-bit grey',
    'width': W, 'height': H, 'west': -180, 'east': 180, 'north': NORTH, 'south': -NORTH,
    'grey': base64.b64encode(out.tobytes()).decode('ascii'),
}, open(OUT, 'w'))
print('relief ->', OUT, os.path.getsize(OUT), 'bytes')
