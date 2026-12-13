"""Fetch cataloged photos once at build time. A failed download is not counted."""
import io, os, time, json, hashlib, urllib.request, urllib.parse
from PIL import Image, ImageOps
from photo_tools import ROOT, read_json, render_catalog, write_json
from discover_photos import HEADERS

def main():
    c=read_json('photo-catalog.json'); dest=ROOT/'photos'; dest.mkdir(exist_ok=True); local={}; failed={}; hashes={}; duplicates=set(); start=time.monotonic()
    for k,x in c['photos'].items():
        target=dest/(k+'.webp')
        stamp=dest/(k+'.source')
        identity=hashlib.sha256((x['source']+'\n'+x['original']).encode('utf-8')).hexdigest()
        try:
            if time.monotonic()-start>1200 and not target.exists(): raise TimeoutError('build photo download time limit')
            if target.exists() and (not stamp.exists() or stamp.read_text(encoding='utf-8').strip()!=identity): raise ValueError('Existing image retained for manual source review')
            if target.exists():
                try:
                    with Image.open(target) as im: im.verify()
                except Exception: raise ValueError('Existing file retained for manual inspection')
            if not target.exists():
                last=ValueError('no usable source')
                # Prefer the catalogued thumbnail and canonical Commons API resolver; then original.
                special='https://commons.wikimedia.org/wiki/Special:FilePath/'+urllib.parse.quote(x['file'].replace(' ','_'),safe='')+'?width=960'
                for url in dict.fromkeys([x['url'],x.get('alternate'),special,x['original']]):
                    if not url: continue
                    try:
                        req=urllib.request.Request(url,headers={**HEADERS,'Accept':'image/*'})
                        with urllib.request.urlopen(req,timeout=18) as r:
                            raw=r.read(32*1024*1024+1)
                        if len(raw)>32*1024*1024: raise ValueError('source too large')
                        with Image.open(io.BytesIO(raw)) as im:
                            im=ImageOps.exif_transpose(im).convert('RGB'); im.thumbnail((1280,960),Image.Resampling.LANCZOS)
                            tmp=target.with_suffix('.tmp'); im.save(tmp,format='WEBP',quality=84,method=4); tmp.replace(target)
                        stamp.write_text(identity,encoding='utf-8'); last=None; break
                    except Exception as exc: last=exc; time.sleep(.5)
                if last is not None: raise last
            digest=hashlib.sha256(target.read_bytes()).hexdigest()
            if digest in hashes:
                duplicates.add(k); raise ValueError('duplicate image content of '+hashes[digest])
            hashes[digest]=k; local[k]='photos/'+target.name; print('OK',k,flush=True)
        except Exception as exc: failed[k]=str(exc); print('UNAVAILABLE',k,str(exc),flush=True)
        time.sleep(.35)
    # Do not use a duplicate photo as a second destination's image.
    for p,keys in list(c['exact'].items()):
        remaining=[k for k in keys if k not in duplicates]
        if remaining: c['exact'][p]=remaining
        else: del c['exact'][p]
    report=render_catalog(c,local); write_json('download-report.json',{'failed':failed,'duplicate_keys':sorted(duplicates),'coverage':report})
    summary='; '.join(f'{k}: {v}' for k,v in report.items()); print(summary,flush=True)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a',encoding='utf-8') as f: f.write('## TROOK photo build\n\n'+ '\n'.join(f'- {k}: {v}' for k,v in report.items())+'\n\nSee the downloadable build reports for unresolved destinations. Machine matches are not visually audited.\n')
if __name__=='__main__': main()
