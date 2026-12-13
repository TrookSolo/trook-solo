import json,hashlib,urllib.parse as url
from pathlib import Path
P=Path(__file__).resolve().parent
def read(f):return json.loads((P/f).read_text(encoding='utf8'))
data=json.loads((P/'data.js').read_text(encoding='utf8').split('=',1)[1].strip().rstrip(';'))
ps=[p for p in data['places'] if not p.get('alias')]
ids={p['id'] for p in data['places']}
assert len(ids)==len(data['places']) and set(str(i) for i in range(477))<=ids
assert len(ps)==len({p['local'].casefold() for p in ps})
assert len(ps)==len({p['name'] for p in ps})
assert len({tuple(p['g']['xy']) for p in ps if 'xy' in p['g']})==sum('xy'in p['g'] for p in ps)
for p in ps:
 assert p['cat'] and p['region'] in [r['id'] for r in data['regions']]
 for i,key in [(0,'destination'),(1,'query')]:
  u=url.urlparse(p['links'][i]['url'])
  m=url.parse_qs(u.query)
  assert u.hostname=='www.google.com' and m['api']==['1'] and m[key],p['id']
  if not i:assert m['avoid']==['tolls,ferries']
for k,v in data['road']['pairs'].items():
 a,b=k.split('_')
 assert {a,b}<=ids and a!=b and min(v)>0
catalog=read('photo-catalog.json')
local=read('photos-local.json')
keys=[k for keys in catalog['exact'].values() for k in keys]
assert len(set(keys))==len(keys)
digests=set()
for k,file in local.items():
 x=catalog['photos'][k]
 assert x['licenseUrl'] and x['author'] and x['source']
 path=P/file
 assert path.with_suffix('.source').read_text().strip()==hashlib.sha256((x['source']+chr(10)+x['original']).encode()).hexdigest()
 digests.add(hashlib.sha256(path.read_bytes()).hexdigest())
assert len(local)==len(digests)
print('Checked',len(ps),'destinations,',len(local),'photos,',len(data['road']['pairs']),'driving estimates.')
