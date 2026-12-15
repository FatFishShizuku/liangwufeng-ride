from pathlib import Path
import base64
here = Path(__file__).resolve().parent
root = here.parent
assets = root / 'assets'
tpl = (here / 'index.template.html').read_text(encoding='utf-8')
def uri(name):
    return 'data:image/webp;base64,' + base64.b64encode((assets / name).read_bytes()).decode()
out = tpl.replace('__IMG_SHEET__', uri('sheet.webp')).replace('__IMG_FACE__', uri('face.webp'))
(root / 'index.html').write_text(out, encoding='utf-8')
print('built', root / 'index.html', len(out), 'chars')