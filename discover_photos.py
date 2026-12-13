"""One-time build discovery for all unillustrated destinations.
Conservative: exact Turkish label/alias + Turkish country + same province in P131
hierarchy + coordinates + unique entity + P18 + permitted Commons license.
Never use a nearby place's image as a substitute. Results are machine matches,
not human visual validation. Missing/ambiguous sources stay missing.
"""
import json, re, time, urllib.parse, urllib.request, urllib.error
from collections import defaultdict
from photo_tools import ROOT, read_json, write_json, places, plain, norm, filekey, is_safe_license, render_catalog

PROVINCES={'0':['İstanbul'],'1':['İstanbul'],'2':['Kocaeli'],'3':['Sakarya'],'4':['Düzce'],'5':['Bolu'],'6':['Kırklareli','Tekirdağ','Edirne','İstanbul'],'7':['Yalova','Bursa'],'8':['Zonguldak'],'9':['Bartın'],'10':['Karabük'],'11':['Bilecik'],'12':['Eskişehir'],'13':['Çanakkale'],'14':['Balıkesir']}
HEADERS={'User-Agent':'TROOKTravelPhotoBuilder/2.0 (https://github.com/TrookSolo/trook-solo; public travel guide photo attribution)','Accept':'application/json'}

def api(url,params,timeout=35):
    req=urllib.request.Request(url+'?'+urllib.parse.urlencode(params),headers=HEADERS)
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req,timeout=timeout) as r:
                data=json.load(r)
            if data.get('error',{}).get('code')=='maxlag' and attempt==0:
                time.sleep(3); continue
            return data
        except urllib.error.HTTPError as exc:
            if attempt or exc.code not in (429,500,502,503,504): raise
            try: delay=min(20,max(2,float(exc.headers.get('Retry-After','3'))))
            except ValueError: delay=3
            time.sleep(delay)

def label_options(p):
    full=p['local'].strip(); names={full}; prov=([p['g']['pr']] if p.get('g',{}).get('pr') else PROVINCES.get(p['region'],[]))
    for pr in prov:
        # Only strip an explicit trailing province qualifier. Do not strip district or feature type.
        if norm(full).endswith(' '+norm(pr)):
            stem=re.sub(r'[\s–—,]+$','',full[:-len(pr)]).strip()
            if len(stem)>=3: names.add(stem)
    return sorted(names)

def query_batch(ps):
    # VALUES bind each candidate to its allowed province. Exact label/alias matching, not fuzzy search.
    vals=[]
    for p in ps:
        for name in label_options(p):
            for pr in ([p['g']['pr']] if p.get('g',{}).get('pr') else PROVINCES.get(p['region'],[])):
                for province in [pr,pr+' ili']:
                    vals.append('('+json.dumps(p['id'])+' '+json.dumps(name,ensure_ascii=False)+'@tr '+json.dumps(province,ensure_ascii=False)+'@tr)')
    query='''SELECT DISTINCT ?pid ?item ?image WHERE {
      VALUES (?pid ?name ?province) { '''+' '.join(vals)+''' }
      ?item (rdfs:label|skos:altLabel) ?name ; wdt:P625 ?coord .
      ?item wdt:P131+ ?admin .
      ?admin rdfs:label ?province .
      { ?item wdt:P17 wd:Q43 } UNION { ?admin wdt:P17 wd:Q43 }
      OPTIONAL { ?item wdt:P18 ?image . }
    }'''
    data=api('https://query.wikidata.org/sparql',{'query':query,'format':'json'},timeout=45)
    results=defaultdict(lambda:defaultdict(set))
    for row in data['results']['bindings']:
        pid=row['pid']['value']; qid=row['item']['value'].rsplit('/',1)[-1]; imgs=results[pid][qid]
        if row.get('image'): imgs.add(urllib.parse.unquote(row['image']['value'].rsplit('/',1)[-1]).replace('_',' '))
    return results

def get_commons(file):
    data=api('https://commons.wikimedia.org/w/api.php',{'action':'query','format':'json','formatversion':2,'redirects':1,'titles':'File:'+file,'prop':'imageinfo','iiprop':'url|mime|size|sha1|extmetadata','iiurlwidth':960,'maxlag':5})
    page=data['query']['pages'][0]; ii=page['imageinfo'][0]; meta=ii.get('extmetadata',{}); author=plain(meta.get('Artist',{}).get('value')); lic=plain(meta.get('LicenseShortName',{}).get('value')); lu=plain(meta.get('LicenseUrl',{}).get('value')).replace('http://creativecommons.org/','https://creativecommons.org/');
    if not author or not is_safe_license(lic,lu): raise ValueError('missing reusable license or author')
    if ii.get('mime') not in ['image/jpeg','image/png','image/webp'] or min(ii['width'],ii['height'])<450: raise ValueError('not a suitable raster photo')
    title=page['title'].removeprefix('File:'); description=plain(meta.get('ImageDescription',{}).get('value'))
    if re.search(r'\b(map|logo|flag|coat of arms|sign|harita|bayrak|tabela|stamp|diagram|poster|screenshot|plan|chart)\b',norm(title)): raise ValueError('possible non-landscape image')
    orig=ii['url']; thumb=ii.get('thumburl',orig)
    if any(urllib.parse.urlparse(u).hostname not in ('upload.wikimedia.org','thumb.wikimedia.org') or not u.startswith('https://') for u in [orig,thumb]): raise ValueError('unexpected source host')
    return {'file':title,'author':author,'license':lic,'licenseUrl':lu,'source':ii['descriptionurl'].replace('http://','https://',1),'url':thumb,'alternate':thumb,'original':orig,'sha1':ii.get('sha1','')}

def choose(p,entities,used,usedsha,fetch=get_commons):
    if len(entities)!=1: return None,'ambiguous entity' if entities else 'no exact geographic entity'
    qid,images=next(iter(entities.items()));
    # Broad names without a specific feature or explicit geographic qualifier require manual review.
    if len(norm(p['local']).split())<2: return None,'short name: manual review required'
    if not re.fullmatch(r'Q\d+',qid): return None,'invalid entity'
    if not images: return None,'entity has no image'
    for file in sorted(images):
        if filekey(file) in used: continue
        try: x=fetch(file)
        except (ValueError,KeyError,IndexError): continue
        if filekey(x['file']) in used or (x.get('sha1') and x['sha1'] in usedsha): continue
        x.update(title=p['name'],match='wikidata',wikidata='https://www.wikidata.org/wiki/'+qid)
        return x,'matched Wikidata entity (not visually reviewed)'
    return None,'no unique reusable photo'

def main():
    c=read_json('photo-catalog.json'); missing=[p for p in places() if not p.get('alias') and p['id'] not in c['exact']]; used={filekey(v['file']) for v in c['photos'].values()}; usedsha={v['sha1'] for v in c['photos'].values() if v.get('sha1')}; report=[]; start=time.monotonic(); failures=0
    for offset in range(0,len(missing),12):
        batch=missing[offset:offset+12]
        if time.monotonic()-start>900 or failures>=4:
            report.extend({'id':p['id'],'place':p['local'],'status':'not queried: network/time limit'} for p in missing[offset:]); break
        try: found=query_batch(batch); failures=0
        except Exception as exc:
            failures+=1; print('QUERY ERROR',str(exc),flush=True); report.extend({'id':p['id'],'place':p['local'],'status':'query failed'} for p in batch); continue
        for p in batch:
            try:
                x,status=choose(p,found.get(p['id'],{}),used,usedsha)
                if x:
                    k='wd'+p['id']; c['photos'][k]=x; c['exact'][p['id']]=[k]; used.add(filekey(x['file'])); usedsha.add(x['sha1']) if x.get('sha1') else None
            except Exception as exc: status='metadata request failed'; print(p['id'],str(exc),flush=True)
            report.append({'id':p['id'],'place':p['local'],'status':status}); print(p['id'],status,flush=True); time.sleep(.2)
        time.sleep(.8)
    write_json('discovery-report.json',report); print(render_catalog(c,read_json('photos-local.json')),flush=True)

if __name__=='__main__': main()
