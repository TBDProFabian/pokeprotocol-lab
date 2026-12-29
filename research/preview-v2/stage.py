"""Fail closed before the symmetrical *offline* protocol; never alter main/live."""
from pathlib import Path
import hashlib,json,shutil
root=Path('reports/preview-v2')
gate=json.loads((root/'gate.json').read_text())
source=json.loads((root/'source.json').read_text())
assert gate['source']==source and gate['sourceRun']==52444059469
assert gate['games']==200 and gate['baselineWins']==134 and gate['candidateWins']>=134
assert gate['passed'] is True and gate['controlReplays']==8 and gate['maxDrop']<=.15
assert gate['candidateHash']=='897a6b28df705faac1fb5188ff7edf71bf4dbe7bbab928d0f17f7c92497dcb0b'
assert gate['liveAuthorization'] is False and gate['productionPolicyChanged'] is False
d=Path('champions-lab/src/engine/policy')
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
p=d/'preview.ts';h=d/'heuristic.ts';pc=d/'preview-v2-candidate.ts';hc=d/'heuristic-v2-candidate.ts'
for path,key in [(p,'baselinePreviewSha256'),(h,'baselineTurnSha256'),(pc,'candidatePreviewSha256'),(hc,'candidateTurnSha256')]:
    assert digest(path)==source[key]
shutil.copyfile(pc,p)
s=hc.read_text();a="import {choosePreview} from './preview-v2-candidate.ts';"
assert s.count(a)==1
h.write_text(s.replace(a,"import {choosePreview} from './preview.ts';",1))
out=Path('reports/offline/discovery')
out.mkdir(parents=True,exist_ok=True)
record={'scope':'experimental v2 symmetric offline rerun; no production promotion','gateFileSha256':digest(root/'gate.json'),'previewCandidateSha256':digest(p),'turnCandidateSha256':digest(h),'referenceRun':gate['sourceRun'],'candidateSeedHash':gate['candidateHash'],'liveAuthorization':False,'productionPolicyChanged':False}
with (out/'preview-policy.json').open('x') as f:json.dump(record,f,indent=2)
print(json.dumps(record))
