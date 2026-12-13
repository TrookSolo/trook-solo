"""Download only the curated, attributed photographs; convert to local WebP.
Run with internet and Pillow. Unavailable files are not marked as local.
"""
import io, json, time, urllib.request
from pathlib import Path
from PIL import Image, ImageOps
ROOT = Path(__file__).resolve().parent
CATALOG = json.loads((ROOT / 'photo-catalog.json').read_text())['photos']
DEST = ROOT / 'photos'; DEST.mkdir(exist_ok=True)
local = {}
for key, photo in CATALOG.items():
    target = DEST / (key + '.webp')
    try:
        if target.exists():
            with Image.open(target) as im: im.verify()
        else:
            last = None
            for url in dict.fromkeys([photo['url'], photo['alternate'], photo['original']]):
                try:
                    req = urllib.request.Request(url, headers={'User-Agent':'TROOKTravelPhotoBuilder/1.0 (curated Wikimedia Commons photo reuse; https://github.com/)'})
                    with urllib.request.urlopen(req, timeout=25) as response:
                        content = response.read(32 * 1024 * 1024 + 1)
                    if len(content) > 32 * 1024 * 1024: raise ValueError('image too large')
                    with Image.open(io.BytesIO(content)) as im:
                        im = ImageOps.exif_transpose(im).convert('RGB'); im.thumbnail((1280,960),Image.Resampling.LANCZOS)
                        tmp = target.with_suffix('.tmp'); im.save(tmp,format='WEBP',quality=84,method=4); tmp.replace(target)
                    last = None; break
                except Exception as exc:
                    last = exc; time.sleep(1)
            if last is not None: raise last
        local[key] = 'photos/' + target.name
        print('OK', key, flush=True)
    except Exception as exc:
        print('UNAVAILABLE',key,str(exc),flush=True)
    time.sleep(.7)
(ROOT/'photos-local.json').write_text(json.dumps(local))
(ROOT/'photos-local.js').write_text('window.TROOK_LOCAL_PHOTOS='+json.dumps(local)+';\n')
print(f'{len(local)}/{len(CATALOG)} photographs available locally.')
