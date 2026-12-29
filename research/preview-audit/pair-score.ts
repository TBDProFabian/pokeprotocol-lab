// Lead-only diagnostic v1. Reuse the sampled bring-four/Mega routes, but consider
// actual possible pairs instead of adding unconditional job-tag points.
// We intentionally keep coefficients fixed before opening the archived outcomes.
// Still a heuristic; no use of the observed opposing lead or hindsight battle result.
type Pair = [Unit, Unit];
type LeadField = {weather?: string, terrain?: string};
function pairChoices(units: Unit[]): Pair[] {
    const out: Pair[] = [];
    for (let i=0;i<units.length;i++) for(let j=i+1;j<units.length;j++) out.push([units[i],units[j]]);
    return out;
}
function fieldOptions(a: Pair,b: Pair): LeadField[] {
    const wx: Record<string,string> = {drizzle:'raindance',drought:'sunnyday',sandstream:'sandstorm',snowwarning:'snowscape'};
    const tx: Record<string,string> = {grassysurge:'grassyterrain',psychicsurge:'psychicterrain',electricsurge:'electricterrain',mistysurge:'mistyterrain'};
    const all=[...a,...b];
    // Every distinct active setter is considered; conflicts are ambiguous at preview.
    const w=[...new Set(all.map(u=>wx[u.ability]).filter(Boolean))];
    const t=[...new Set(all.map(u=>tx[u.ability]).filter(Boolean))];
    return (w.length?w:[undefined]).flatMap(weather=>(t.length?t:[undefined]).map(terrain=>({weather,terrain})));
}
function opponentPriorityBlocked(target: Unit, defenders: Pair, f: LeadField): boolean {
    if(defenders.some(u=>['armortail','dazzling','queenlymajesty'].includes(u.ability))) return true;
    const grounded=!target.types.includes('Flying')&&target.ability!=='levitate'&&toID(target.set.item)!=='airballoon';
    return f.terrain==='psychicterrain'&&grounded;
}
function fakeOutLegal(target: Unit, defenders: Pair, f: LeadField): boolean {
    return !target.types.includes('Ghost')&&!['innerfocus','shielddust'].includes(target.ability)
        &&toID(target.set.item)!=='covertcloak'&&!opponentPriorityBlocked(target,defenders,f);
}
function matchupLeadScores(dex: Dex,mine: Unit[],bring: number[],
    routes: {units: Unit[]}[],weights: number[]): {pair:[number,number],score:number}[] {
    const memo=new Map<string,number>();
    function hit(a: Unit,b: Unit,move: string,f: LeadField): number {
        const k=JSON.stringify([a.key,b.key,move,f.weather,f.terrain]);
        const c=memo.get(k);if(c!==undefined)return c;
        const mv=dex.getMove(move);
        if(!mv||mv.category==='Status'||mv.id==='fakeout')return 0;
        const r=calculate({species:a.species,set:a.set},{species:b.species,set:b.set},mv.name,f);
        const avg=r.rolls.reduce((x,y)=>x+y,0)/r.rolls.length;
        const weather=f.weather;
        let acc=mv.accuracy===true?1:mv.accuracy/100;
        if(mv.id==='blizzard'&&weather==='snowscape')acc=1;
        if(['thunder','hurricane'].includes(mv.id)){
            if(weather==='raindance')acc=1;
            if(weather==='sunnyday')acc=0.5;
        }
        const tempo=chargeTempo(mv,a.set.item,{rain:Number(weather==='raindance'),sun:Number(weather==='sunnyday')});
        const v=Math.max(0,Math.min(1,(avg/r.defenderMaxHP)*acc*tempo));
        if(!Number.isFinite(v))throw Error('non-finite lead damage');
        memo.set(k,v);return v;
    }
    type Attack = [number,number];
    function plans(a: Unit,targets: Pair,f: LeadField): Attack[] {
        const out: Attack[]=[[0,0]];
        for(const m of a.moves){
            const mv=dex.getMove(m);if(!mv||mv.category==='Status'||mv.id==='fakeout')continue;
            const pressure=(b: Unit)=> {
                if(mv.priority>0&&opponentPriorityBlocked(b,targets,f))return 0;
                // Speed is a modest tempo multiplier, not an oracle of move order.
                const fast=mv.priority>0||a.stats.spe>b.stats.spe?1:a.stats.spe===b.stats.spe?0.5:0;
                return hit(a,b,m,f)*(0.85+0.15*fast);
            };
            const x=pressure(targets[0]),y=pressure(targets[1]);
            if(mv.spread)out.push([x,y]);else out.push([x,0],[0,y]);
        }
        return out;
    }
    function pressure(a: Pair,b: Pair,f: LeadField) {
        const all=a.map(u=>plans(u,b,f));
        let best=0;
        const individual=all.map(p=>Math.max(...p.map(x=>Math.min(1,x[0])+Math.min(1,x[1]))));
        for(const x of all[0])for(const y of all[1]){
            const p=Math.min(1,x[0]+y[0]),q=Math.min(1,x[1]+y[1]);
            // Cap overkill and give modest credit for projected knockouts.
            best=Math.max(best,(p+q)/2+0.05*(Number(p>=0.99)+Number(q>=0.99)));
        }
        return {best,individual};
    }
    function utility(a: Pair,b: Pair,f: LeadField,own: ReturnType<typeof pressure>,enemy: ReturnType<typeof pressure>): number {
        // A legal flinch can buy tempo, but an unconditional +0.30 per bearer
        // obscures damage, immunities, Protect, and the cost of not attacking.
        // Value at most one such action so double Fake Out is not automatically preferred.
        let fake=0;
        for(let i=0;i<2;i++)if(a[i].tags.has('fakeout')){
            for(let j=0;j<2;j++)if(fakeOutLegal(b[j],b,f)){
                fake=Math.max(fake,0.12*Math.max(0,enemy.individual[j]-0.30*own.individual[i])*(b[j].moves.includes('protect')?0.75:1));
            }
        }
        let flips=0,reverse=0;
        for(const u of a)for(const v of b){
            if(u.stats.spe<=v.stats.spe&&2*u.stats.spe>v.stats.spe)flips++;
            if(u.stats.spe<v.stats.spe)reverse++;
        }
        const speed=Math.max(a.some(u=>u.tags.has('tailwind'))?0.10*flips/4:0,
            a.some(u=>u.tags.has('trickroom'))?0.08*reverse/4:0);
        const veil=f.weather==='snowscape'&&a.some(u=>u.moves.includes('auroraveil'))?0.12*Math.min(1,enemy.best):0;
        const screens=a.some(u=>u.moves.includes('reflect')||u.moves.includes('lightscreen'))?0.06*Math.min(1,enemy.best):0;
        return Math.min(0.24,fake+speed+veil+screens);
    }
    const pairs=pairChoices(mine);
    let i=0;
    const out:{pair:[number,number],score:number}[]=[];
    for(let x=0;x<mine.length;x++)for(let y=x+1;y<mine.length;y++){
        const a=pairs[i++];let score=0,denom=0;
        for(let k=0;k<routes.length;k++){
            const weight=weights[k];if(weight<=0)continue;
            const vals=pairChoices(routes[k].units).map(b=>{
                const fields=fieldOptions(a,b);
                return fields.reduce((sum,f)=>{
                    const us=pressure(a,b,f),them=pressure(b,a,f);
                    return sum+us.best-them.best+utility(a,b,f,us,them)-utility(b,a,f,them,us);
                },0)/fields.length;
            });
            // No knowledge of actual enemy choice: retain all six possible openings,
            // with a modest robustness term for the most punishing opening.
            score+=weight*(0.75*vals.reduce((s,v)=>s+v,0)/vals.length+0.25*Math.min(...vals));
            denom+=weight;
        }
        if(!denom||!Number.isFinite(score))throw Error('invalid lead score');
        out.push({pair:[bring[x],bring[y]],score:score/denom});
    }
    return out;
}
