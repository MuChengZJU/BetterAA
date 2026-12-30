"""Package the production build and snapshot as a portable HTML file."""
import base64
import json
import re
from pathlib import Path

base = Path(__file__).resolve().parents[1]
dist = base / 'offline'


def inline(path, mime):
    data = (dist / path.lstrip('/')).read_bytes()
    return 'data:' + mime + ';base64,' + base64.b64encode(data).decode()


icon = inline('lens.svg', 'image/svg+xml')
html = (dist / 'index.html').read_text().replace('/lens.svg', icon)
css = next((dist / 'assets').glob('index-*.css')).read_text()
css = re.sub(r'url\((/assets/[^)]+.woff2)\)', lambda m: 'url('+inline(m[1], 'font/woff2')+')', css)
js = next((dist / 'assets').glob('index-*.js')).read_text().replace('/lens.svg', icon)
data = json.loads((base / 'public/models.json').read_text())
js = 'window.aaSnapshot=' + json.dumps(data, allow_nan=False) + ';\n' + js
html = re.sub('<script[^>]* src=[^>]*></script>', '', html)
html = re.sub('<link rel="stylesheet"[^>]*>', lambda m: '<style>'+css+'</style>', html)
html = html.replace('</body>', '<script type="module">'+js.replace('</script', '<\\/script')+'</script></body>')
(dist / 'AA-Lens.html').write_text(html)
