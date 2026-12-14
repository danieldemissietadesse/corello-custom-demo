"""Build the portable job studio. Pass a local esbuild executable as the first argument."""
import base64
import json
import mimetypes
from pathlib import Path
import re
import subprocess
import sys
import zipfile

root = Path(__file__).resolve().parents[1] / 'dist'
html = (root / 'demo.html').read_text() if (root / 'demo.html').exists() else (root / 'index.html').read_text()
records = json.loads((root / 'shop-files/records.json').read_text())
assets = {}
def data_url(name):
    if name not in assets:
        mime = mimetypes.guess_type(name)[0] or 'application/octet-stream'
        encoded = base64.b64encode((root / name).read_bytes()).decode('ascii')
        assets[name] = 'data:' + mime + ';base64,' + encoded
    return assets[name]
for name in ['assets/mark.svg','assets/impeller.webp','assets/impeller-plan.webp','shop-files/sample-files.zip']:
    data_url(name)
for doc in records:
    data_url('shop-files/' + doc['filename'])
css = (root / 'studio.css').read_text()
def inline_css(match):
    name = match[1]
    return "url('" + data_url(name) + "')"
css = re.sub(r"url\('\./([^']+)'\)", inline_css, css)
for name in ['assets/impeller.webp','assets/mark.svg']:
    html = html.replace('"./'+name+'"','"'+assets[name]+'"')
html = html.replace('<link rel="stylesheet" href="./studio.css">','<style>'+css+'</style>')
bundle = subprocess.run([sys.argv[1],str(root/'studio.js'),'--bundle','--format=iife','--minify','--charset=utf8','--target=es2020','--log-level=error'],check=True,capture_output=True,text=True).stdout
csv_files = sorted((root / 'shop-files').glob('inspection-*.csv'))
for f in csv_files:
    data_url('shop-files/'+f.name)
payload = {'records':records,'checklists':{f.name:f.read_text() for f in csv_files}, 'assets':{name:v for name,v in assets.items() if not name.endswith('.woff2')}}
data_script = 'globalThis.INSPECTION_OFFLINE='+json.dumps(payload,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')+';'
html = html.replace('<script type="module" src="./studio.js"></script>','')
html = html.replace('</body>', '<script>'+data_script+'</script><script>'+bundle.replace('</script','<\\/script')+'</script></body>')
html = html.replace('href="./shop-files/sample-files.zip"', 'download="Inspection-Job-1842-sample-files.zip" href="'+assets['shop-files/sample-files.zip']+'"')
(root / 'inspection-offline.html').write_text(html)
print('Built standalone HTML,',len(html.encode('utf-8')),'bytes')

with zipfile.ZipFile(root / 'inspection-offline.zip', 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    archive.write(root / 'inspection-offline.html', 'Inspection-Job-1842.html')
