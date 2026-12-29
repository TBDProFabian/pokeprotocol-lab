"""Retain exact decision-time fact rows and frozen model, plus compact replay proofs."""
import base64,gzip,hashlib,json,sys,zipfile
from pathlib import Path
z=zipfile.ZipFile(sys.argv[1]);target=Path(sys.argv[2]);target.mkdir(parents=True,exist_ok=True)
sha=lambda b:hashlib.sha256(b).hexdigest()
members={Path(n).name:z.read(n) for n in z.namelist() if not n.endswith('/')}
def j(n):return json.loads(members[n+'.json'])
def enc(x):return json.dumps(x,separators=(',',':'),ensure_ascii=True).encode()
chunks={}
def gz(name,bytes_):
    blob=base64.b64encode(gzip.compress(bytes_,mtime=0))
    parts=[]
    for i in range(0,len(blob),180000):
        p=f'{name}.json.gz.b64.part{i//180000:03}'
        (target/p).write_bytes(blob[i:i+180000]+b'\n');parts.append(p)
    chunks[name]=parts
proofs=[]
for phase in ['training','validation']:
    rows=j(phase);raw=j(phase+'-replays')
    index={(r['seed'],r['foe'],r['arm']):r for r in raw};assert len(index)==len(raw)
    for r in rows:
        p={}
        for a,b in r['battles'].items():
            if b['reusedFrom'] is not None:continue
            arm=r['recommendation']['arm'] if a=='M' else a
            x=index.pop((r['seed'],r['foe'],arm))
            assert all(x[k]==b[k] for k in ['win','evidence','applied','ko']) and x['decision']==r['decision']
            q={'rawRecordSha256':sha(enc(x)),'actualArm':arm,'attempts':x['evidence']['attempts'],'win':x['win'],'applied':x['applied']}
            if x['decision']:
                idx=x['decision']['index'];q['prefixSha256']=sha(enc(x['trace'][:idx]));q['traceDecision']=x['trace'][idx]
                exp=x['decision']['alternatives']['base' if arm=='A' else arm]['choice']
                assert q['traceDecision']['choice']==exp and q['traceDecision']['side']==x['side']
                if a!='A':assert q['prefixSha256']==p['A']['prefixSha256']
            p[a]=q
        proofs.append({'nativeToken':r['nativeToken'],'proofs':p})
    assert not index
    gz(phase,members[phase+'.json'])
for name in ['panel','model']:gz(name,members[name+'.json'])
gz('proofs',enc(proofs)+b'\n')
for name in ['training-summary','gate']:(target/(name+'.json')).write_bytes(members[name+'.json'])
g,t=j('gate'),j('training-summary')
receipt={'schema':'pokeprotocol.tactical-fact-receipt.v1','run':int(sys.argv[3]),'artifactId':int(sys.argv[4]),'artifactSha256':sha(Path(sys.argv[1]).read_bytes()),'workflowCommit':sys.argv[5],'nativeGames':t['nativeGames']+g['nativeGames'],'nativeAttempts':t['nativeAttempts']+g['nativeAttempts'],'priorRun':52604597497,'promoted':False,'liveAuthorization':False,'originalMembers':{n:sha(b) for n,b in members.items()},'chunks':chunks,'retainedMembers':{p.name:sha(p.read_bytes()) for p in sorted(target.glob('*')) if p.name!='receipt.json'}}
(target/'receipt.json').write_bytes(enc(receipt)+b'\n')
print(json.dumps({'nativeGames':receipt['nativeGames'],'nativeAttempts':receipt['nativeAttempts'],'training':t,'gate':g,'chunks':{k:len(v) for k,v in chunks.items()}},indent=2))
