"""Install case-independent, experimental sibling sources only; no live policy swap."""
import hashlib
import json
from pathlib import Path
BASE = Path('champions-lab/src/engine/policy/preview.ts')
HEUR = BASE.with_name('heuristic.ts')
OUT = Path('reports/preview-v2')
ROOT = Path('research/preview-v2')
def digest(s): return hashlib.sha256(s.encode()).hexdigest()
def replace(s,a,b):
    assert s.count(a)==1, f'expected unique anchor: {a[:120]}'
    return s.replace(a,b,1)
def build_preview(old):
    anchor='export function analyzePreview(dex: Dex, info: PreviewInfo, u: number): PreviewAnalysis {'
    s=replace(old,anchor,ROOT.joinpath('turn-one.ts').read_text()+'\n'+anchor)
    s=replace(s,'\tconst chosenRoute = myRoutes[sample(sol.row, u)];\n\tconst bring = chosenRoute.bring;',
              '\tconst picked = chooseJointPreview2(dex, mine, theirRoutes, myRoutes, sol, payoff, u);\n\tconst {chosenRoute, bring, leadScores} = picked;')
    start='\tconst leadWeather = theirRoutes.map(route => estimateWeather(dex, chosenRoute.units, route.units));'
    end='\tleadScores.sort((p, q) => q.score - p.score);'
    assert s.count(start)==s.count(end)==1
    a,b=s.index(start),s.index(end);assert a<b
    s=s[:a]+s[b:]
    s=replace(s,'\tchosenMega: number | null;','\tchosenMega: number | null;\n\tpreviewDiagnostics?: unknown;')
    s=replace(s,'chosenMega: chosenRoute.mega, leadScores','chosenMega: chosenRoute.mega, leadScores, previewDiagnostics: picked.diagnostics')
    return s
def build_heuristic(old):
    # Candidate improves denial value for dangerous opposing setup and accounts for conditional priority.
    s=replace(old,"import {choosePreview} from './preview.ts';","import {choosePreview} from './preview-v2-candidate.ts';")
    s=replace(s,"else if (SETUP_MOVES.has(mv.id) && threatened < 0.3) p = 0.15;",
              "else if (SETUP_MOVES.has(mv.id)) p = threatened < 0.3 ? 0.25 : 0.08;")
    s=replace(s,"else if (o.kind === 'support') v += o.p * 0.3;",
              "else if (o.kind === 'support') v += o.p * (SETUP_MOVES.has(o.move.id) ? 0.65 : 0.3);")
    s=replace(s,"const acc = (move.accuracy === true ? 1 : move.accuracy / 100) * (1 - stopped)",
              "const conditional = ['suckerpunch','thunderclap'].includes(move.id);\n\t\t\t\tconst conditionalOK = !conditional || (!!pl?.move && pl.move.category !== 'Status' && !pl.switchTo && pFirst(model, j, move, mega, pl.mon!, pl.move, pl.mega)>0);\n\t\t\t\tconst acc = Number(conditionalOK) * (move.accuracy === true ? 1 : move.accuracy / 100) * (1 - stopped)")
    s=replace(s,"const acc = (pl.move.accuracy === true ? 1 : pl.move.accuracy / 100) * pAct[i] * chargeNow(model, pl.mon, pl.move, pl.mega);",
              """const conditional = ['suckerpunch','thunderclap'].includes(pl.move.id);
                const attackChance = conditional ? opp[t].reduce((sum,o)=>sum+(o.kind==='attack'?o.p*pFirst(model,pl.mon!,pl.move!,pl.mega,def,o.move,o.mega):0),0) : 1;
                const acc = attackChance * (pl.move.accuracy === true ? 1 : pl.move.accuracy / 100) * pAct[i] * chargeNow(model, pl.mon, pl.move, pl.mega);""")
    return s
def main():
    old=BASE.read_text()
    assert digest(old)=='7a3752ccf9c2c39832410ce35b621b8317f965cbc7f613484af83c9b1b7bcef9'
    v1=BASE.with_name('preview-audit-candidate.ts')
    assert digest(v1.read_text())=='c78a1700d341a286e2f075e0ca1dbdf3dd61e8ff390f5c574ca1ca3ffe94a916'
    oldh=HEUR.read_text()
    assert digest(oldh)=='fc61bc81e63ec8a8652055c45a8ed4939c5eb1548e6e34c5dbeccfd7bf11c4a9'
    preview=build_preview(old)
    heur=build_heuristic(oldh)
    for path,src in ((BASE.with_name('preview-v2-candidate.ts'),preview),(HEUR.with_name('heuristic-v2-candidate.ts'),heur)):
        with path.open('x') as f:f.write(src)
    OUT.mkdir(parents=True,exist_ok=True)
    data={'scope':'offline experiment only','baselinePreviewSha256':digest(old),'v1PreviewSha256':digest(v1.read_text()),'baselineTurnSha256':digest(oldh),'candidatePreviewSha256':digest(preview),'candidateTurnSha256':digest(heur),'liveAuthorization':False}
    (OUT/'source.json').write_text(json.dumps(data,indent=2)+'\n')
    print(json.dumps(data))
if __name__=='__main__':main()
