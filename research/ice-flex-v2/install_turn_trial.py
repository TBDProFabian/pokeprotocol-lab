#!/usr/bin/env python3
"""Isolated turn-value sensitivity overlay, installed only after native certification."""
from pathlib import Path
import hashlib, json, sys
p=Path(sys.argv[1])/"src/engine/policy/heuristic.ts"
original=p.read_text()
s=original
def edit(old,new,count=1):
    global s
    if s.count(old)!=count: raise RuntimeError(f"Unexpected anchor count {s.count(old)} != {count}: {old!r}")
    s=s.replace(old,new)
for expression,count in [
    ("0.65 * Math.min(d.hpFrac, h.fracMax) + 0.35 * h.ko",1),
    ("0.65 * Math.min(j.hpFrac, h.fracMax) + 0.35 * h.ko",3),
    ("0.65 * Math.min(b.hpFrac, h.fracMax) + 0.35 * h.ko",2),
    ("0.65 * expFrac + 0.35 * ko",1),
    ("0.65 * Math.min(pl.mon.hpFrac, self / maxHP) + (self >= myHP ? 0.35 : 0)",1),
    ("0.65 * Math.min(ally.hpFrac, r.rolls[8] / ally.stats.hp) + 0.35 * r.koChance",1),
    ("0.65 * expFrac + ko * (0.35 + 0.8 * denial)",1),
]:
    edit(expression,expression.replace("0.65","trialDamage").replace("0.35","trialKO"),count)
edit("export const POSITION_WEIGHT = 0.15;", """export const POSITION_WEIGHT = 0.15;
let trialDamage=0.65, trialKO=0.35;
export function withTurnValueWeights<T>(hp:number, ko:number, choose:()=>T):T {
    if(!Number.isFinite(hp)||!Number.isFinite(ko)||hp<0||ko<0||Math.abs(hp+ko-1)>1e-9)throw new Error('invalid trial weights');
    const before=[trialDamage,trialKO];
    trialDamage=hp;trialKO=ko;
    try { return choose(); } finally { [trialDamage,trialKO]=before; }
}""")
p.write_text(s)
out=Path("reports/ice-flex-v2");out.mkdir(parents=True,exist_ok=True)
h=lambda v:hashlib.sha256(v.encode()).hexdigest()
(out/"turn-overlay.json").write_text(json.dumps({"baseline":h(original),"experimental":h(s),"scope":"direct hit / KO value terms in own policy and its modeled opponent; leaves status, healing, denial and mechanics intact"},indent=2)+"\n")
