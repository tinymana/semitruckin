#!/usr/bin/env python3
"""Bundles src/ and the spritesheet into a single self-contained index.html."""
import base64, io, os
from PIL import Image
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
b = io.BytesIO(); Image.open(f'{R}/assets/semi_truck_spritesheet.png').save(b, 'WEBP', lossless=True, quality=100, method=6)
uri = 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()
html = open(f'{R}/src/template.html').read().replace('%%GAME%%', open(f'{R}/src/game.js').read().replace('</script', '<\\/script')).replace('%%SHEET%%', uri)
open(f'{R}/index.html', 'w').write(html); print('index.html', len(html)//1024, 'KB')
