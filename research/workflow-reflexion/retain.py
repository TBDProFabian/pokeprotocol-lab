"""Deterministic research archive; verify regenerated artifacts byte for byte."""
import argparse,base64,gzip,hashlib,json
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument('mode',choices=['save','verify'])
p.add_argument('exact',type=Path);p.add_argument('graded',type=Path);p.add_argument('review',type=Path)
p.add_argument('archive',type=Path);a=p.parse_args()
sha=lambda b:hashlib.sha256(b).hexdigest()
sources={f'{name}-{k}.json':d/f'{k}.json' for name,d in [('exact',a.exact),('graded',a.graded)] for k in ['model','gate','family','event']}
sources['review.json']=a.review
if a.mode=='save':
 a.archive.mkdir(parents=True,exist_ok=True);members={}
 for n,src in sources.items():
  b=src.read_bytes();data=base64.b64encode(gzip.compress(b,mtime=0));chunks=[]
  for i in range(0,len(data),180000):
   file=f'{n}.gz.b64.part{i//180000:03}';blob=data[i:i+180000]+b'\n'
   (a.archive/file).write_bytes(blob);chunks.append({'path':file,'sha256':sha(blob)})
  members[n]={'sha256':sha(b),'chunks':chunks}
 (a.archive/'receipt.json').write_text(json.dumps({'schema':'pokeprotocol.workflow-reflexion-receipt.v1','nativeSourceRun':52612274993,'newNativeGames':0,'productionPolicyChanged':False,'liveAuthorization':False,'members':members},separators=(',',':'))+'\n')
else:
 r=json.loads((a.archive/'receipt.json').read_bytes());assert r['nativeSourceRun']==52612274993 and r['newNativeGames']==0 and not r['productionPolicyChanged'] and not r['liveAuthorization']
 assert set(r['members'])==set(sources)
 for n,src in sources.items():
  m=r['members'][n];parts=[]
  for c in m['chunks']:
   blob=(a.archive/c['path']).read_bytes();assert sha(blob)==c['sha256'];parts.append(blob.strip())
  b=gzip.decompress(base64.b64decode(b''.join(parts)));assert sha(b)==m['sha256'];assert b==src.read_bytes(),n
 print('Verified',len(sources),'byte-identical regenerated research artifacts')
