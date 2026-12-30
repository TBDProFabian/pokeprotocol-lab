"""Keep full native traces, public facts, panel, terminal outcomes and reflection records."""
import base64,gzip,hashlib,json,sys,zipfile
from pathlib import Path
z=Path(sys.argv[1]);dest=Path(sys.argv[2]);dest.mkdir(parents=True,exist_ok=False)
sha=lambda x:hashlib.sha256(x).hexdigest()
with zipfile.ZipFile(z) as f:
 members={Path(n).name:f.read(n) for n in f.namelist() if not n.endswith('/')}
assert set(members)=={'panel.json','rows.json','native-replays.json','reflections.json','gate.json','audit.json'}
gate=json.loads(members['gate.json'])
assert not gate['productionPolicyChanged'] and not gate['liveAuthorization']
chunks={}
for name,blob in members.items():
 if name in ('gate.json','audit.json'):
  (dest/name).write_bytes(blob);continue
 data=base64.b64encode(gzip.compress(blob,mtime=0));parts=[]
 for i in range(0,len(data),180000):
  key=f'{name}.gz.b64.part{i//180000:03}';(dest/key).write_bytes(data[i:i+180000]+b'\n');parts.append(key)
 chunks[name]=parts
r={'schema':'pokeprotocol.public-lookahead-receipt.v1','run':int(sys.argv[3]),'artifactId':int(sys.argv[4]),'artifactSha256':sha(z.read_bytes()),'workflowCommit':sys.argv[5],
   'sourceRun':52612274993,'nativeGames':gate['nativeGames'],'nativeAttempts':gate['nativeAttempts'],'passed':gate['passed'],'productionPolicyChanged':False,'liveAuthorization':False,
   'originalMembers':{k:sha(v) for k,v in members.items()},'chunks':chunks,'retainedMembers':{p.name:sha(p.read_bytes()) for p in sorted(dest.glob('*'))}}
(dest/'receipt.json').write_text(json.dumps(r,separators=(',',':'))+'\n')
print(json.dumps({'nativeGames':r['nativeGames'],'attempts':r['nativeAttempts'],'passed':r['passed'],'parts':{k:len(v) for k,v in chunks.items()}},indent=2))
