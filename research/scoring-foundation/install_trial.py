#!/usr/bin/env python3
"""Install an isolated scoring research overlay AFTER native M-D certification.
Never install this in Arena or production. Exact anchors fail closed.
"""
from pathlib import Path
import sys, hashlib, json
p=Path(sys.argv[1])/"src/engine/policy/preview.ts"
original=p.read_text()
s=original
def replace(old,new):
    global s
    if s.count(old)!=1:
        raise RuntimeError(f"expected one scoring anchor: {old[:120]!r}")
    s=s.replace(old,new,1)

replace("function commanderPair(units: Unit[]): boolean {", """type TrialWeights = {commanderBring:number; commanderLead:number; roles:number; duels:number; leadMatchup:number};
const defaultTrialWeights: TrialWeights = {commanderBring:1,commanderLead:1,roles:1,duels:1,leadMatchup:1};
let trialWeights = defaultTrialWeights;
function commanderPair(units: Unit[]): boolean {""")
replace("s += commanderValue(units, vs);", "s += commanderValue(units, vs) * trialWeights.commanderBring;")
replace("return s;\n}\n\nfunction bringValue", "return trialWeights.roles === 1 ? s : s * trialWeights.roles + commanderValue(units, vs) * trialWeights.commanderBring * (1 - trialWeights.roles);\n}\n\nfunction bringValue")
replace("return s / (mine.length * theirs.length) + roleScore(mine, theirs) - roleScore(theirs, mine);",
        "return trialWeights.duels * s / (mine.length * theirs.length) + roleScore(mine, theirs) - roleScore(theirs, mine);")
replace("let s = commanderPair([a,b]) ? commanderValue([a,b],theirs)*1.7 : 0;",
        "let s = commanderPair([a,b]) ? commanderValue([a,b],theirs)*1.7*trialWeights.commanderLead : 0;")
replace("s += 0.25 * off / 4;", "s += trialWeights.leadMatchup * 0.25 * off / 4;")
replace("export function analyzePreview(dex: Dex, info: PreviewInfo, u: number): PreviewAnalysis {",
        "export function analyzePreview(dex: Dex, info: PreviewInfo, u: number, forcedBring?: number[]): PreviewAnalysis {")
replace("const myBrings = n === 6 ? BRINGS : [Array.from({length: Math.min(4, n)}, (_, i) => i)];",
        """if (forcedBring && (forcedBring.length !== 4 || new Set(forcedBring).size !== 4 || forcedBring.some(i=>!Number.isInteger(i)||i<0||i>=n))) throw new Error('invalid forced bring');
	const myBrings = forcedBring ? [forcedBring] : n === 6 ? BRINGS : [Array.from({length: Math.min(4, n)}, (_, i) => i)];""")
s += """
// Trial scope is synchronous and restored even if an assertion or scoring call throws.
// Used only in this offline workflow; the unmodified opponent retains default weights.
export function analyzeTrialPreview(dex: Dex, info: PreviewInfo, u: number, profile: Partial<TrialWeights>, forcedBring?: number[]): PreviewAnalysis {
  for(const [key,value] of Object.entries(profile)) {
    if(!Object.hasOwn(defaultTrialWeights,key)||typeof value!=='number'||!Number.isFinite(value)||value<0||value>2) throw new Error('invalid trial weight: '+key);
  }
  const previous=trialWeights;
  trialWeights={...defaultTrialWeights,...profile};
  try { return analyzePreview(dex,info,u,forcedBring); }
  finally { trialWeights=previous; }
}
"""
p.write_text(s)
h=lambda text:hashlib.sha256(text.encode()).hexdigest()
Path("reports/scoring-foundation").mkdir(parents=True,exist_ok=True)
Path("reports/scoring-foundation/overlay.json").write_text(json.dumps({"scope":"offline diagnostic only","baseline":h(original),"patched":h(s)},indent=2)+"\n")
