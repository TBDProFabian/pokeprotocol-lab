"""Preserve the raw fixed sensitivity study; no live policy promotion."""
import base64,gzip,hashlib,json,sys,zipfile
from pathlib import Path
z=Path(sys.argv[1]);dest=Path(sys.argv[2]);dest.mkdir(parents=True,exist_ok=False)
sha=lambda b:hashlib.sha256(b).hexdigest()
with zipfile.ZipFile(z) as f:
    members={Path(n).name:f.read(n) for n in f.namelist() if not n.endswith('/')}
assert set(members)=={'gate.json','results.json'}
gate=json.loads(members['gate.json'])
assert not gate['productionPolicyChanged'] and not gate['liveAuthorization']
chunks={}
for name,blob in members.items():
    if name=='gate.json':
        (dest/name).write_bytes(blob)
        continue
    b64=base64.b64encode(gzip.compress(blob,mtime=0));parts=[]
    for i in range(0,len(b64),90000):
        p=f'{name}.gz.b64.part{i//90000:03}';(dest/p).write_bytes(b64[i:i+90000]+b'\n');parts.append(p)
    chunks[name]=parts
receipt={'schema':'pokeprotocol.public-lookahead-stress-receipt.v1','run':int(sys.argv[3]),'artifactId':int(sys.argv[4]),'artifactSha256':sha(z.read_bytes()),'workflowCommit':sys.argv[5],
 'sourceRun':52669689294,'productionPolicyChanged':False,'liveAuthorization':False,'originalMembers':{k:sha(v) for k,v in members.items()},'chunks':chunks,'retainedMembers':{p.name:sha(p.read_bytes()) for p in sorted(dest.glob('*'))}}
(dest/'receipt.json').write_text(json.dumps(receipt,separators=(',',':'))+'\n')
print(json.dumps({'cases':gate['cases'],'pairedCells':gate['pairedCells'],'parts':{k:len(v) for k,v in chunks.items()}},indent=2))
