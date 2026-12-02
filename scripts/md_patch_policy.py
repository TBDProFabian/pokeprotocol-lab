#!/usr/bin/env python3
"""M-D policy compatibility. Only public information and legal requests are used."""
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1])/"src/engine"
manifest={}
def edit(path,replacements):
    p=root/path;s=p.read_text();t=s
    for old,new in replacements:
        if t.count(old)!=1:raise RuntimeError(f"{path}: expected unique anchor {old[:80]!r}")
        t=t.replace(old,new,1)
    p.write_text(t)
    manifest[path]={"before":hashlib.sha256(s.encode()).hexdigest(),"after":hashlib.sha256(t.encode()).hexdigest()}
edit("policy/preview.ts",[
("export function roleScore(units: Unit[], vs: Unit[]): number {", """// Commander is a pair interaction, not a species preference. Estimate its payoff
// only when both participants are brought, discounting visible counterplay.
function commanderPair(units: Unit[]): boolean {
    return units.some(u => toID(u.set.species)==='dondozo') &&
        units.some(u => toID(u.set.species).startsWith('tatsugiri') && u.ability==='commander');
}
function commanderValue(units: Unit[], vs: Unit[]): number {
    if (!commanderPair(units)) return 0;
    const reset = vs.some(u => u.moves.includes('haze') || u.moves.includes('clearsmog') ||
        u.moves.includes('psychup') || u.ability==='unaware' || toID(u.set.item)==='mirrorherb');
    return reset ? 0.22 : 0.48;
}
export function roleScore(units: Unit[], vs: Unit[]): number {"""),
("if (has('spreader')) s += 0.03;","if (has('spreader')) s += 0.03;\n\ts += commanderValue(units, vs);"),
("let s = 0;\n\t\tfor (const unit of [a, b]) {","let s = commanderPair([a,b]) ? commanderValue([a,b],theirs)*1.7 : 0;\n\t\tfor (const unit of [a, b]) {")])
edit("view.ts",[
("'throatchop', 'saltcure',","'commanding', 'commanded', 'throatchop', 'saltcure',")])
edit("policy/actions.ts",[
("return !!m && !m.fainted;","return !!m && !m.fainted && !m.volatiles.includes('commanding');"),
("if (!mon || mon.condition.endsWith(' fnt') || act.commanding)","if (!mon || mon.condition.endsWith(' fnt') || !act || mon.commanding || act.commanding || view.me.mons.some(m=>m.active && m.position===slot && m.volatiles.includes('commanding')))")])
edit("policy/model.ts",[
("if (m.active && !m.fainted) me[m.position] = mk(m, 'me');","if (m.active && !m.fainted && !m.volatiles.includes('commanding')) me[m.position] = mk(m, 'me');"),
("if (m.active && !m.fainted) opp[m.position] = mk(m, 'opp');","if (m.active && !m.fainted && !m.volatiles.includes('commanding')) opp[m.position] = mk(m, 'opp');")])
edit("policy/heuristic.ts",[
("if (id === 'tailwind') v += tailwindValue(model) * pAct;","""if (id === 'tailwind') v += tailwindValue(model) * pAct;
    // Value removing public boosts symmetrically; never assume a particular species.
    if (id === 'haze') {
        const pressure = (u: MonModel | null) => {
            if (!u) return 0;
            const b = u.view.boosts;
            return ['atk','def','spa','spd','spe'].reduce((sum,k)=>sum+(b[k]||0),0);
        };
        v += Math.max(-0.7,Math.min(0.9,0.095*(model.opp.reduce((sum,u)=>sum+pressure(u),0)-model.me.reduce((sum,u)=>sum+pressure(u),0))))*pAct;
    }
    if (id === 'clearsmog' && target) {
        const net = ['atk','def','spa','spd','spe'].reduce((sum,k)=>sum+(target.view.boosts[k]||0),0);
        if (!target.view.volatiles.includes('substitute') && !target.types.includes('Steel')) v += Math.max(-0.4,Math.min(0.65,net*0.08))*pAct;
    }""")])
# Resolve a stone against the actual registered form (including shared stones).
edit("dex.ts",[
("megaForStone(stone: string): DexSpecies | undefined {\n\t\treturn this.data.species.find(s => s.isMega && s.megaStone === toID(stone));","megaForStone(stone: string, registered?: string): DexSpecies | undefined {\n\t\tconst base = registered ? toID(registered) : '';\n\t\tconst item = this.getItem(stone);\n\t\tif (base && item?.megaStone) {\n\t\t\tconst route = Object.entries(item.megaStone).find(([name])=>toID(name)===base);\n\t\t\treturn route ? this.getSpecies(route[1]) : undefined;\n\t\t}\n\t\treturn this.data.species.find(s => s.isMega && s.megaStone === toID(stone));")])
edit("policy/preview.ts",[
("dex.megaForStone(set.item)","dex.megaForStone(set.item, set.species)"),
("const megaCapable = !!mega && mega.baseId === base.id;","const megaCapable = !!mega;")])
edit("policy/model.ts",[
("dex.megaForStone(stone)","dex.megaForStone(stone, mv.species)"),
("if (!base || mega.baseId !== base.id) return null;","if (!base) return null;")])
out=Path("reports/md/policy-overlay.json")
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(json.dumps({"scope":"public Commander pairing/targeting and boost reset heuristics; no forced leads","files":manifest},indent=2)+"\n")
