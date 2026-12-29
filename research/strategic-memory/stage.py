"""Only enable a fixed ablation arm that passed both precommitted gates; ephemeral runner."""
import hashlib,json
from pathlib import Path
root=Path('reports/strategic-memory')
read=lambda x:json.loads(x.read_text())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
gate=read(root/'gate.json');sel=read(root/'selection.json');src=read(Path('reports/preview-v2/source.json'))
assert gate['identity']==sel['identity'] and gate['panelDigest']==sel['panelDigest']==sha(root/'panel.json')
assert gate['selectionSha256']==sha(root/'selection.json') and gate['modelSha256']==sha(root/'model.json')
assert gate['chosen']==sel['chosen'] and gate['chosen'] in ('B','C','D')
arm=gate['chosen'];s=sel['summary'][arm]
assert sel['nativeGames']==800 and s['games']==200 and s['baselineWins']==134 and s['candidateWins']>=134 and s['maxDrop']<=.15 and s['passed']
assert gate['passed'] and gate['fixed']['games']==96 and gate['fixed']['candidateWins']>=gate['fixed']['baselineWins']
assert not gate['liveAuthorization'] and not gate['productionPolicyChanged']
d=Path('champions-lab/src/engine/policy');p=d/'preview.ts';h=d/'heuristic.ts';v1=d/'preview-audit-candidate.ts';v2=d/'preview-v2-candidate.ts';turn=d/'heuristic-v2-candidate.ts'
for path,key in [(p,'baselinePreviewSha256'),(h,'baselineTurnSha256'),(v1,'v1PreviewSha256'),(v2,'candidatePreviewSha256'),(turn,'candidateTurnSha256')]:
    assert sha(path)==src[key]
if arm=='C':p.write_bytes(v1.read_bytes())
else:
    a='const chosen=best.score-first.score>=.045?best:first;'
    b=v2.read_text();assert b.count(a)==1
    p.write_text(b.replace(a,'const chosen=first;',1))
if arm in ('C','D'):
    a="import {choosePreview} from './preview-v2-candidate.ts';"
    b=turn.read_text();assert b.count(a)==1
    h.write_text(b.replace(a,"import {choosePreview} from './preview.ts';",1))
out=Path('reports/offline/discovery');out.mkdir(parents=True,exist_ok=True)
record={'scope':'fixed arm; symmetric offline protocol only; memory advisor not auto-promoted','arm':arm,'gateSha256':sha(root/'gate.json'),'candidateSeedHash':sel['identity']['teamHash'],'previewCandidateSha256':sha(p),'turnCandidateSha256':sha(h),'liveAuthorization':False,'productionPolicyChanged':False}
with (out/'preview-policy.json').open('x') as f:json.dump(record,f,indent=2)
print(json.dumps(record))
