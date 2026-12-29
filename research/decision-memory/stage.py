"""Stage only a fixed decision intervention that passed both gates; ephemeral runner only."""
import hashlib,json
from pathlib import Path
root=Path('reports/decision-memory')
read=lambda p:json.loads(p.read_text())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
gate=read(root/'gate.json');sel=read(root/'selection.json');src=read(Path('reports/preview-v2/source.json'))
assert gate['identity']==sel['identity'] and gate['panelDigest']==sel['panelDigest']==sha(root/'panel.json')
assert gate['selectionSha256']==sha(root/'selection.json') and gate['modelSha256']==sha(root/'model.json')
assert gate['chosen']==sel['chosen'] and gate['chosen'] in ('P','S') and gate['passed']
arm=gate['chosen'];s=sel['summary'][arm]
assert s['games']==200 and s['baselineWins']==134 and s['candidateWins']>=134 and s['maxDrop']<=.15 and s['passed']
assert s['materialLeadT2CandidateWins']>s['materialLeadT2BaselineWins']
assert gate['fixed']['games']==96 and gate['fixed']['changed']>0 and gate['fixed']['candidateWins']>=gate['fixed']['baselineWins']
assert not gate['liveAuthorization'] and not gate['productionPolicyChanged']
d=Path('champions-lab/src/engine/policy');p=d/'preview.ts';h=d/'heuristic.ts';v1=d/'preview-audit-candidate.ts'
for path,key in [(p,'baselinePreviewSha256'),(h,'baselineTurnSha256'),(v1,'v1PreviewSha256')]:assert sha(path)==src[key]
assert sha(Path('research/decision-memory/decision.mjs'))==sel['identity']['decisionSha256']
txt=h.read_text()
def replace(a,b):
    global txt
    assert txt.count(a)==1,a
    txt=txt.replace(a,b,1)
replace("import {choosePreview} from './preview.ts';","import {choosePreview} from './preview.ts';\nimport {eligible as conversionEligible, alternatives as conversionAlternatives} from '../../../../research/decision-memory/decision.mjs';")
replace('private legacy: boolean;','private legacy: boolean;\n\tprivate conversionUsed = false;')
replace('return encodeJoint(this.pick(joints, model));',f"""const ordinary = encodeJoint(this.pick(joints, model));
        if (!this.conversionUsed && conversionEligible(view)) {{
            const options = conversionAlternatives(view, joints, ordinary, encodeJoint);
            if (options) {{
                this.conversionUsed = true;
                return options.{arm}.choice;
            }}
        }}
        return ordinary;""")
p.write_bytes(v1.read_bytes());h.write_text(txt)
out=Path('reports/offline/discovery');out.mkdir(parents=True,exist_ok=True)
record={'scope':'fixed one-decision arm, symmetric offline diagnostic only, memory not promoted','arm':arm,'gateSha256':sha(root/'gate.json'),'candidateSeedHash':sel['identity']['teamHash'],'previewCandidateSha256':sha(p),'turnCandidateSha256':sha(h),'decisionSha256':sel['identity']['decisionSha256'],'liveAuthorization':False,'productionPolicyChanged':False}
with (out/'preview-policy.json').open('x') as f:json.dump(record,f,indent=2)
print(json.dumps(record))
