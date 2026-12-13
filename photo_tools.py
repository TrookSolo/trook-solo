"""Shared catalog utilities. No network at import time."""
import html, json, re, unicodedata, urllib.parse
from pathlib import Path
ROOT=Path(__file__).resolve().parent

def read_json(name): return json.loads((ROOT/name).read_text(encoding='utf-8'))
def write_json(name,obj): (ROOT/name).write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
def places(): return json.loads((ROOT/'data.js').read_text(encoding='utf-8').split('=',1)[1].rstrip(';\n'))['places']
def plain(s): return ' '.join(html.unescape(re.sub(r'<[^>]*>',' ',str(s or ''))).split())
def norm(s):
    s=unicodedata.normalize('NFKD',str(s).casefold().replace('ı','i'))
    return ' '.join(re.findall(r'\w+', ''.join(ch for ch in s if not unicodedata.combining(ch))))
def filekey(s): return unicodedata.normalize('NFC',str(s).replace('_',' ')).casefold().strip()
def is_safe_license(license,url):
    p=urllib.parse.urlparse(url)
    return p.scheme=='https' and p.hostname=='creativecommons.org' and bool(re.fullmatch(r'/(licenses/(by|by-sa)/[1-4]\.[05](?:/[\w-]+)?|publicdomain/(zero|mark)/1\.0)/?',p.path)) and bool(license)
def render_catalog(c,local=None):
    local=local or {}; ps=[p for p in places() if not p.get('alias')]; e=html.escape; n=len(ps); covered=len(c['exact']); auto=sum(any(c['photos'][k].get('match') in ('wikidata','commons-auto') for k in keys) for keys in c['exact'].values()); downloaded=sum(any(k in local for k in keys) for keys in c['exact'].values());
    assert set(c['exact'])<=set(p['id'] for p in ps)
    keys=[k for ks in c['exact'].values() for k in ks]; assert len(set(keys))==len(keys) and all(k in c['photos'] for k in keys)
    assert len({filekey(x['file']) for x in c['photos'].values()})==len(c['photos'])
    (ROOT/'photos.js').write_text('window.TROOK_PHOTOS='+json.dumps(c,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
    write_json('photo-catalog.json',c); write_json('photos-local.json',local)
    (ROOT/'photos-local.js').write_text('window.TROOK_LOCAL_PHOTOS='+json.dumps(local)+';\n')
    report={'destinations_total':n,'destinations_with_curated_photo_source':covered-auto,'destinations_with_automatic_source':auto,'destinations_with_photo_source':covered,'destinations_without_source':n-covered,'catalog_photo_records':len(c['photos']),'local_photo_files':len(local),'destinations_with_local_photo':downloaded}
    write_json('photo-coverage.json',report)
    bykey={k:p['name'] for p in ps for k in c['exact'].get(p['id'],[])}
    sections=[]
    for k,x in c['photos'].items():
        how=x.get('reviewNote') or ('مطابقة آلية؛ لم تراجع بصرياً' if x.get('match') in ('wikidata','commons-auto') else 'مصدر مدرج في الكتالوج')
        status='صورة محلية جاهزة' if k in local else 'لم تُنزّل محلياً'
        sections.append(f'<section class="box"><h2>{e(bykey.get(k,x["title"]))}</h2><p>{e(x["title"])} · {how} · {status}</p><p dir="ltr">{e(x["file"])} · {e(x["author"])}</p><p><a href="{e(x["source"])}">صفحة الصورة الأصلية</a> · <a href="{e(x["licenseUrl"])}">{e(x["license"])}</a>{" · <a href="+chr(34)+e(x["wikidata"])+chr(34)+">عنصر Wikidata</a>" if x.get("wikidata") else ""}</p></section>')
    missing=''.join(f'<li>{e(p["name"])} — <span dir="ltr">{e(p["local"])}</span></li>' for p in ps if p['id'] not in c['exact'])
    (ROOT/'photo-credits.html').write_text(f'<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>حقوق الصور | TROOK TRAVEL</title><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="turkey.css?v=16"></head><body><main class="wrap" style="padding:24px 0"><a href="index.html">← العودة للموقع</a><h1>مصادر الصور والتراخيص</h1><p><a href="photo-review.html">البحث عن صور الوجهات المتبقية</a></p><p>{covered} من {n} وجهة لها مصدر صورة مخصص؛ {covered-auto} من الكتالوج و{auto} مطابقة آلية غير مراجعة بصرياً. {downloaded} وجهة لها صورة محلية بالفعل. {n-covered} وجهة دون مصدر. الصور المحلية صُغرت وحُوّلت إلى WebP. لا نستبدل الوجهة بصورة منطقة أخرى.</p><details class="box"><summary>الوجهات التي لا يوجد لها مصدر ({n-covered})</summary><ul>{missing}</ul></details>{"".join(sections)}</main></body></html>',encoding='utf-8')
    review=[]
    for p in ps:
        if p["id"] in c["exact"]:continue
        q=urllib.parse.quote_plus(p["local"]+" "+p.get("g",{}).get("pr","")+" Türkiye")
        review.append(f'<section class="box"><h2><a href="index.html#place/{p["id"]}">{e(p["name"])}</a></h2><p>{e(p["local"])}</p><div class="actions"><a class="txt" href="https://commons.wikimedia.org/w/index.php?search={q}&amp;title=Special:MediaSearch&amp;type=image">ويكيميديا</a><a class="txt" href="https://www.google.com/search?tbm=isch&amp;q={q}">صور Google</a><a class="txt" href="https://www.google.com/maps/search/?api=1&amp;query={q}">صور الزوار</a></div></section>')
    (ROOT/'photo-review.html').write_text(f'<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>استكمال الصور | TROOK</title><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="turkey.css?v=16"><main class="wrap inner"><a href="index.html">العودة إلى الدليل</a><h1>وجهات تنتظر صورة مرخصة · {len(review)}</h1><p>هذه روابط للبحث فقط. راجع المكان والمصور والترخيص قبل الاستخدام.</p>{"".join(review)}</main></html>',encoding='utf-8')
    return report
