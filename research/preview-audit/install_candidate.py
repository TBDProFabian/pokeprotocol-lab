"""Create a sibling preview module for diagnostic A/B; never replace production policy."""
from pathlib import Path
from hashlib import sha256
import json
BASE = Path('champions-lab/src/engine/policy/preview.ts')
CANDIDATE = BASE.with_name('preview-audit-candidate.ts')
HELPER = Path('research/preview-audit/pair-score.ts')
OUT = Path('reports/preview-audit')
old = BASE.read_text()
anchor = 'export function analyzePreview(dex: Dex, info: PreviewInfo, u: number): PreviewAnalysis {'
start = '\tconst leadWeather = theirRoutes.map(route => estimateWeather(dex, chosenRoute.units, route.units));'
end = '\tleadScores.sort((p, q) => q.score - p.score);'
for a in [anchor,start,end]:
    assert old.count(a)==1, f'pinned anchor changed: {a}'
a,b=old.index(start),old.index(end)
assert a<b
replace = """\t// Keep the sampled four and Mega route untouched. Score only lead ordering.
\tconst leadScores = matchupLeadScores(dex, chosenRoute.units, bring, theirRoutes, sol.col);
"""
candidate=old[:a]+replace+old[b:]
candidate=candidate.replace(anchor,HELPER.read_text()+'\n'+anchor,1)
assert not CANDIDATE.exists()
CANDIDATE.write_text(candidate)
OUT.mkdir(parents=True,exist_ok=True)
(OUT/'source.json').write_text(json.dumps({'baseline_sha256':sha256(old.encode()).hexdigest(),'candidate_sha256':sha256(candidate.encode()).hexdigest(),'scope':'lead-only; no production source changed; no promotion'},indent=2)+'\n')
