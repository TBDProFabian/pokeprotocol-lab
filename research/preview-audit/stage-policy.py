"""Require precommitted gate before enabling candidate within the ephemeral offline run."""
import hashlib
import json
from pathlib import Path
import shutil
base=Path('champions-lab/src/engine/policy/preview.ts')
candidate=base.with_name('preview-audit-candidate.ts')
root=Path('reports/preview-audit')
gate=json.loads((root/'launch-gate.json').read_text())
source=json.loads((root/'source.json').read_text())
digest=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert gate['source']==source
assert gate['games']==200 and gate['baselineWins']==132 and gate['candidateWins']>=132
assert gate['passed'] is True and gate['maxDrop']<=0.15
assert gate['replayed']+gate['unchangedOrderedPreview']==200 and gate['controlReplays']==4
assert gate['targeted']=={'games':32,'baselineWins':10,'candidateWins':14,'rescued':4,'regressions':0}
assert digest(base)==source['baseline_sha256'] and digest(candidate)==source['candidate_sha256']
assert gate['candidateHash']=='897a6b28df705faac1fb5188ff7edf71bf4dbe7bbab928d0f17f7c92497dcb0b'
# Workflow-only source swap. No persistent production policy change.
shutil.copyfile(candidate,base)
assert digest(base)==source['candidate_sha256']
out=Path('reports/offline/discovery')
out.mkdir(parents=True,exist_ok=True)
record={'scope':'experimental offline only; same preview policy for every arm and opponent; no live or production promotion',
        'gateFileSha256':digest(root/'launch-gate.json'),'previewBaselineSha256':source['baseline_sha256'],
        'previewCandidateSha256':source['candidate_sha256'],'candidateSeedHash':gate['candidateHash'],
        'baselineSourceRun':gate['sourceRun'],'liveAuthorization':False}
with (out/'preview-policy.json').open('x') as f:json.dump(record,f,indent=2)
print(json.dumps(record))
