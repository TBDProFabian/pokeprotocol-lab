"""Retain exact model, frozen panel and compact native evidence from a verified action ZIP."""
import base64,gzip,hashlib,json,sys,zipfile
from pathlib import Path
z=zipfile.ZipFile(sys.argv[1]); target=Path(sys.argv[2]);target.mkdir(parents=True,exist_ok=True)
sha=lambda b:hashlib.sha256(b).hexdigest()
content={Path(n).name:z.read(n) for n in z.namelist() if not n.endswith('/')}
j=lambda n:json.loads(content[n+'.json'])
def saved(name,b):
    (target/name).write_bytes(b)
def gz(name,b):
    saved(name+'.gz.b64',base64.b64encode(gzip.compress(b,mtime=0))+b'\n')
def canonical(x):return json.dumps(x,separators=(',',':'),ensure_ascii=True).encode()
proofs=[]
for phase in ['training','validation']:
    rows=j(phase);raw=j(phase+'-replays');replays={(r['seed'],r['foe'],r['arm']):r for r in raw}
    assert len(raw)==len(replays)
    for r in rows:
        pr={}
        for a,b in r['battles'].items():
            if b['reusedFrom'] is not None:continue
            arm=r['recommendation']['arm'] if a=='M' else a
            x=replays.pop((r['seed'],r['foe'],arm))
            assert all(x[k]==b[k] for k in ['win','evidence','applied','ko']) and x['decision']==r['decision']
            p={'rawRecordSha256':sha(canonical(x)),'actualArm':arm,'attempts':x['evidence']['attempts'],'win':x['win'],'applied':x['applied']}
            if x['decision']:
                idx=x['decision']['index'];t=x['decision']['turn']
                p['prefixSha256']=sha(canonical(x['trace'][:idx]));p['traceDecision']=x['trace'][idx]
                expected=x['decision']['alternatives']['base' if arm=='A' else arm]['choice']
                assert p['traceDecision']['choice']==expected and p['traceDecision']['side']==x['side']
                if a!='A':
                    assert p['prefixSha256']==pr['A']['prefixSha256']
                # Keep direct local action evidence around changed outcomes.
                if a!='A' and r['battles']['A']['win']!=b['win']:
                    seen=0;log=[]
                    for line in x['events']:
                        s=line.split('|')
                        if s[1]=='turn':seen=int(s[2])
                        if t<=seen<=t+1 and s[1] in ['turn','move','switch','faint','drag','-mega','win']:log.append(line)
                    p['outcomeChangeEvents']=log
            pr[a]=p
        proofs.append({'nativeToken':r['nativeToken'],'proofs':pr})
    assert not replays
    gz(phase+'.json',content[phase+'.json'])
for name in ['panel','model']:gz(name+'.json',content[name+'.json'])
gz('proofs.json',canonical(proofs)+b'\n')
for name in ['training-summary','gate']:saved(name+'.json',content[name+'.json'])
gate,ts=j('gate'),j('training-summary')
receipt={'schema':'pokeprotocol.family-memory-receipt.v1','run':int(sys.argv[3]),'artifactId':int(sys.argv[4]),'artifactSha256':sha(Path(sys.argv[1]).read_bytes()),'workflowCommit':sys.argv[5],'nativeGames':ts['nativeGames']+gate['nativeGames'],'nativeAttempts':ts['nativeAttempts']+gate['nativeAttempts'],'priorRun':52598424520,'promoted':False,'liveAuthorization':False,'originalMembers':{n:sha(b) for n,b in content.items()},'retainedMembers':{p.name:sha(p.read_bytes()) for p in sorted(target.glob('*')) if p.name!='receipt.json'}}
saved('receipt.json',canonical(receipt)+b'\n')
print(json.dumps({'nativeGames':receipt['nativeGames'],'nativeAttempts':receipt['nativeAttempts'],'training':ts,'gate':gate},indent=2))
