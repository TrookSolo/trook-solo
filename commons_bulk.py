"""Search Commons for every still-unillustrated destination, in one build.
Only explicit feature name AND local geography evidence qualify for an automatic match.
All remaining search results are for review only, not website destination photos.
"""
import html, json, re, time, urllib.parse, urllib.error
from photo_tools import ROOT, read_json, write_json, places, plain, norm, filekey, is_safe_license, render_catalog
from discover_photos import PROVINCES, api, label_options

COMMONS='https://commons.wikimedia.org/w/api.php'
BAD=r'\b(map|logo|flag|coat of arms|sign|harita|bayrak|tabela|stamp|diagram|poster|screenshot|plan|chart|portrait|selfie|coin|medal|wedding|wappen|karte|drawing|illustration|inscription)\b'
# Resolve multi-province groups where the guide names a specific province or district.
OVERRIDES={'85':['Tekirdağ'],'86':['Tekirdağ'],'87':['Tekirdağ'],'88':['Kırklareli'],'121':['Edirne'],'122':['Edirne'],'123':['Kırklareli'],'90':['Yalova'],'94':['Bursa'],'126':['Bursa'],'128':['Yalova'],'129':['Yalova']}
# Only use overrides when the province is clear from the underlying guide or name.
# 123,128,129 are deliberately not narrowed without further evidence.
for k in ['123','128','129','121']: OVERRIDES.pop(k,None)

def has(s,phrase): return bool(phrase) and (' '+norm(phrase)+' ') in (' '+norm(s)+' ')
def provinces(p):
    allowed=([p['g']['pr']] if p.get('g',{}).get('pr') else PROVINCES.get(p['region'],[]))
    if p['id'] in OVERRIDES: return OVERRIDES[p['id']]
    text=p['local']+' '+p['desc']
    exact=[x for x in allowed if has(text,x)]
    if exact:return exact
    for l in p.get('links',[])[:1]:
        q=urllib.parse.parse_qs(urllib.parse.urlparse(l['url']).query).get('destination',[''])[0]
        exact=[x for x in allowed if has(q,x)]
        if exact:return exact
    return allowed

def names(p):
    ns={p['local'].strip()}
    for n in label_options(p): ns.add(n)
    for prov in provinces(p):
        if norm(p['local']).endswith(' '+norm(prov)):
            ns.add(p['local'][:-len(prov)].strip(' ,–—-'))
    return sorted((n for n in ns if len(norm(n))>=3),key=lambda n:(-len(norm(n).split()),n))

def search(query):
    r=api(COMMONS,{'action':'query','format':'json','formatversion':2,'generator':'search','gsrnamespace':6,'gsrlimit':12,'gsrsearch':query,'prop':'imageinfo|categories','cllimit':50,'iiprop':'url|mime|size|sha1|extmetadata','iiurlwidth':960,'maxlag':5},timeout=22)
    if 'error' in r:raise RuntimeError(str(r['error']))
    return r.get('query',{}).get('pages',[])

def candidate(page,p):
    try:
        ii=page['imageinfo'][0]; m=ii.get('extmetadata',{}); file=page['title'].removeprefix('File:')
        author=plain(m.get('Artist',{}).get('value')); lic=plain(m.get('LicenseShortName',{}).get('value')); lu=plain(m.get('LicenseUrl',{}).get('value')).replace('http://creativecommons.org/','https://creativecommons.org/')
        if not author or not is_safe_license(lic,lu):return None
        if ii.get('mime') not in ['image/jpeg','image/png','image/webp'] or min(ii['width'],ii['height'])<450:return None
        if re.search(BAD,norm(file)):return None
        description=plain(m.get('ImageDescription',{}).get('value'))
        categories=' '.join(x['title'].removeprefix('Category:') for x in page.get('categories',[]))
        text=file+' '+description; geo=text+' '+categories
        matches=[n for n in names(p) if has(text,n)]
        prov=[v for v in provinces(p) if has(geo,v)]
        # At least two distinct name words, excluding the province itself.
        strong=[n for n in matches if len(norm(n).split())>=2 and not any(norm(n).replace(norm(v),'').strip().count(' ')==0 for v in provinces(p) if has(n,v))]
        # Place named only in a generic category, or nearby/camera route, is review only.
        bad_context=re.search(r'\b(near|nearby|on the way|road to|yolu|yolunda|yolundan|yakininda|civarinda|approach to)\b',norm(text))
        # Require explicit province in file/description, not merely in a category, for auto assignment.
        direct_prov=[v for v in provinces(p) if has(text,v)]
        automatic=bool(strong and direct_prov and not bad_context)
        orig=ii['url']; thumb=ii.get('thumburl',orig)
        if any(urllib.parse.urlparse(u).hostname not in ('upload.wikimedia.org','thumb.wikimedia.org') or not u.startswith('https://') for u in [orig,thumb]):return None
        source=ii['descriptionurl'].replace('http://','https://',1)
        if urllib.parse.urlparse(source).hostname!='commons.wikimedia.org':return None
        x={'file':file,'author':author,'license':lic,'licenseUrl':lu,'title':p['name'],'source':source,'url':thumb,'alternate':thumb,'original':orig,'sha1':ii.get('sha1',''),'match':'commons-auto','evidence':{'name':matches,'province':prov,'description':description[:450]}}
        return (x,automatic,len(strong)*10+len(direct_prov)*4+len(matches)+len(prov))
    except (KeyError,IndexError,TypeError,ValueError):return None

def urls(p):
    local=p['local']; region=' / '.join(provinces(p)); term=local+' '+region+' Türkiye'
    return {'commons':'https://commons.wikimedia.org/w/index.php?'+urllib.parse.urlencode({'search':term,'title':'Special:MediaSearch','type':'image'}),'google':'https://www.google.com/search?'+urllib.parse.urlencode({'tbm':'isch','q':term}),'maps':'https://www.google.com/maps/search/?'+urllib.parse.urlencode({'api':'1','query':term})}

def review_page(report):
    e=html.escape; sections=[]
    for r in report:
        p=r['place']; u=r['links']; candidates=''.join(f'<li><a href="{e(x["source"])}" target="_blank" rel="noopener">{e(x["file"])}</a> · {e(x["license"])}<br><small>{e(x["evidence"]["description"])}</small></li>' for x in r.get('candidates',[]))
        sections.append(f'<section class="item"><h2>{e(r["name"])}</h2><p dir="auto">{e(p)} · #{e(r["id"])}</p><p>{e(r["status"])}</p><div class="links"><a href="{e(u["commons"])}" target="_blank" rel="noopener">Wikimedia</a><a href="{e(u["google"])}" target="_blank" rel="noopener">بحث الصور</a><a href="{e(u["maps"])}" target="_blank" rel="noopener">خرائط وصور الزوار</a></div>{"<ul>"+candidates+"</ul>" if candidates else ""}</section>')
    (ROOT/'photo-review.html').write_text('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>استكمال مكتبة الصور | TROOK</title><style>body{font-family:system-ui;background:#0b1220;color:#eef2f7;margin:0}main{max-width:900px;margin:auto;padding:24px}a{color:#e4c779}h2{font-size:1.1rem;margin:0}.item{border:1px solid #32425b;background:#142033;border-radius:15px;padding:16px;margin:12px 0}.links{display:flex;gap:15px;flex-wrap:wrap}p,small{color:#c5cede}input{box-sizing:border-box;width:100%;font:inherit;padding:12px;border-radius:9px}li{margin:12px 0}</style></head><body><main><a href="index.html">← الرئيسية</a><h1>مكتبة الصور: البحث والاستكمال</h1><p>النتائج المقترحة هنا للبحث والمراجعة، وليست صوراً معتمدة للوجهة. لا تُعرض أي صورة لوجهة مختلفة. البحث يعتمد على الاسم التركي والمحافظة.</p><input type="search" placeholder="ابحث بالاسم العربي أو التركي" aria-label="بحث" oninput="document.querySelectorAll(\'.item\').forEach(x=>x.hidden=!x.textContent.toLowerCase().includes(this.value.toLowerCase()))">'+''.join(sections)+'</main></body></html>',encoding='utf-8')

def main(offline=False):
    c=read_json('photo-catalog.json'); missing=[p for p in places() if not p.get('alias') and p['id'] not in c['exact']]; used={filekey(x['file']) for x in c['photos'].values()}; hashes={x['sha1'] for x in c['photos'].values() if x.get('sha1')}; report=[]; start=time.monotonic(); failure_streak=0
    for p in missing:
        r={'id':p['id'],'name':p['name'],'place':p['local'],'links':urls(p),'candidates':[],'status':'لم يبدأ البحث الشبكي'}; report.append(r)
        if offline:continue
        if time.monotonic()-start>1800 or failure_streak>=8:
            r['status']='لم يكتمل البحث بسبب حد الوقت أو الاتصال؛ رابط البحث متاح';continue
        try:
            # Prefer a precise feature phrase and one geography; then a broad phrase for review.
            ns=names(p); shortest=min(ns,key=lambda n:len(norm(n).split()))
            province=provinces(p)[0] if len(provinces(p))==1 else ''
            q='"'+shortest.replace('"','')+'"'+(' "'+province+'"' if province and not has(shortest,province) else '')
            pages=search(q); time.sleep(.45)
            if not pages and province:
                pages=search('"'+shortest.replace('"','')+'"');time.sleep(.45)
            found=[]
            for page in pages:
                result=candidate(page,p)
                if not result:continue
                x,auto,score=result
                if filekey(x['file']) in used or (x.get('sha1') and x['sha1'] in hashes):continue
                found.append((x,auto,score))
            found.sort(key=lambda z:(-z[2],z[0]['file']))
            r['candidates']=[x for x,_,_ in found[:5]]
            strong=[x for x,auto,_ in found if auto]
            if strong:
                x=strong[0]; k='commons'+p['id']; c['photos'][k]=x;c['exact'][p['id']]=[k];used.add(filekey(x['file']));
                if x.get('sha1'):hashes.add(x['sha1'])
                r['status']='مطابقة نصية آلية؛ تحتاج مراجعة بصرية'
            else:r['status']='مرشحات للمراجعة فقط' if found else 'لم يعثر على مصدر مناسب'
            failure_streak=0
        except Exception as exc:
            failure_streak+=1;r['status']='تعذر البحث؛ يمكن إعادة المحاولة';r['error']=str(exc)
        print(p['id'],r['status'],flush=True)
    write_json('commons-discovery-report.json',report);review_page(report)
    if not offline: print(render_catalog(c,read_json('photos-local.json')),flush=True)

if __name__=='__main__':
    import sys
    main('--offline' in sys.argv)
