#!/usr/bin/env python3
"""Test-only Aurora Veil scoring: timing forecast then contextual expected damage prevention."""
from pathlib import Path
import sys, hashlib, json
p=Path(sys.argv[1])/"src/engine/policy/heuristic.ts"
original=p.read_text()
old="if (id === 'auroraveil' && !('auroraveil' in model.view.me.conditions) && (model.field.weather === 'snowscape' || model.field.weather === 'snow')) v += 0.3;"
if original.count(old)!=1: raise RuntimeError("Aurora Veil baseline anchor mismatch")
replacement="""if (id === 'auroraveil') {
        if (veilProfile === 'baseline') {
            if (!('auroraveil' in model.view.me.conditions) && (model.field.weather === 'snowscape' || model.field.weather === 'snow')) v += 0.3;
        } else {
            // Weather-changing own switches resolve before moves; a chosen Mega can establish snow this turn.
            // Opponent switches/Mega timing remain uncertain; do not inspect hidden information.
            let weather = model.field.weather;
            const setters: Record<string,string> = {snowwarning:'snow',drought:'sunnyday',drizzle:'raindance',sandstream:'sandstorm'};
            for (const a of plans) if(a.switchTo && setters[a.switchTo.ability]) weather=setters[a.switchTo.ability];
            for (const a of plans) if(a.mega && a.mon?.megaSpecies) {
                const ability=toID(model.dex.getSpecies(a.mon.megaSpecies)?.abilities['0']||'');
                if(setters[ability]) weather=setters[ability];
            }
            const snow=['snow','snowscape','hail'].includes(weather);
            if (!snow || 'auroraveil' in model.view.me.conditions) v -= 0.45;
            else if(veilProfile==='veil_timing') v += 0.30;
            else {
                let incoming=0;
                for(let j=0;j<opp.length;j++){
                    const foe=model.opp[j];
                    if(!foe)continue;
                    for(const option of opp[j])if(option.kind==='attack')incoming+=option.p*oppAttackValue(model,foe,option.move,option.target,option.mega);
                }
                // Approximate remaining protection rather than assume all eight turns are useful.
                const horizon=Math.min(mon.item==='lightclay'?8:5, model.remainingTurns);
                const prevented=Math.max(0.12,Math.min(0.9,incoming*horizon/3));
                v += prevented * pAct;
            }
        }
    }"""
s=original.replace(old,replacement)
anchor="export const POSITION_WEIGHT = 0.15;"
if s.count(anchor)!=1: raise RuntimeError("position anchor mismatch")
s=s.replace(anchor,anchor+"""
let veilProfile='baseline';
export function withVeilProfile<T>(profile:string, choose:()=>T):T {
    if(!['baseline','veil_timing','veil_context'].includes(profile))throw new Error('unknown Veil profile');
    const before=veilProfile;veilProfile=profile;
    try{return choose();}finally{veilProfile=before;}
}
""")
p.write_text(s)
out=Path("reports/overnight-veil-electric");out.mkdir(parents=True,exist_ok=True)
h=lambda x:hashlib.sha256(x.encode()).hexdigest()
(out/"veil-overlay.json").write_text(json.dumps({"baseline":h(original),"trial":h(s),"scope":"offline heuristic only, no mechanics or production changes"},indent=2)+"\n")
