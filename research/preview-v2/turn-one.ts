// Experimental preview only: bounded, simultaneous action evaluation with three
// deterministic damage/accuracy scenarios. Not a replacement for native battle resolution.
type Pair2 = [Unit, Unit];
type Field2 = {weather?: string, terrain?: string};
type Route2 = {bring:number[], bringIndex:number, mega:number|null, units:Unit[]};
type Action2 = {slot:number,id:string,kind:string,priority:number,targets:number[],damage:number[][],rating:number,multi:boolean};
type Lead2 = {pair:[number,number], score:number, mean:number, tail:number, planned:string[]};
const protect2 = new Set(['protect','detect','spikyshield','kingsshield','banefulbunker','silktrap','burningbulwark','obstruct']);
const setup2 = new Set(['nastyplot','swordsdance','calmmind','bulkup','dragondance','quiverdance','irondefense']);
const pair2 = (xs:Unit[]):Pair2[] => xs.flatMap((x,i)=>xs.slice(i+1).map(y=>[x,y] as Pair2));
function fields2(units:Unit[]):Field2[]{
    const wx:Record<string,string>={drizzle:'raindance',drought:'sunnyday',snowwarning:'snowscape',sandstream:'sandstorm'};
    const tx:Record<string,string>={grassysurge:'grassyterrain',psychicsurge:'psychicterrain',electricsurge:'electricterrain',mistysurge:'mistyterrain'};
    const w=[...new Set(units.map(u=>wx[u.ability]).filter(Boolean))];
    const t=[...new Set(units.map(u=>tx[u.ability]).filter(Boolean))];
    return (w.length?w:[undefined]).flatMap(weather=>(t.length?t:[undefined]).map(terrain=>({weather,terrain})));
}
function grounded2(u:Unit){return !u.types.includes('Flying')&&u.ability!=='levitate'&&toID(u.set.item)!=='airballoon';}
function blocked2(u:Unit,enemy:Pair2,f:Field2,p:number){
    return p>0&&(enemy.some(x=>['armortail','dazzling','queenlymajesty'].includes(x.ability))||(f.terrain==='psychicterrain'&&grounded2(u)));
}
function speed2(u:Unit,f:Field2){
    const weather:Record<string,string>={swiftswim:'raindance',chlorophyll:'sunnyday',sandrush:'sandstorm',slushrush:'snowscape'};
    return u.stats.spe*(toID(u.set.item)==='choicescarf'?1.5:1)*(weather[u.ability]&&weather[u.ability]===f.weather||u.ability==='surgesurfer'&&f.terrain==='electricterrain'?2:1);
}
function fake2(u:Unit,enemy:Pair2,f:Field2){return !u.types.includes('Ghost')&&!['innerfocus','shielddust'].includes(u.ability)&&toID(u.set.item)!=='covertcloak'&&!blocked2(u,enemy,f,3);}
function orderValue2(a:Action2,u:Unit[],f:Field2,wind:boolean[],room:boolean){return (room?-1:1)*speed2(u[a.slot],f)*(wind[a.slot>>1]?2:1);}
function evaluateTurn2(units:Unit[], actions:Action2[], f:Field2, scenario:number){
    const hp=[1,1,1,1],flinch=[false,false,false,false],protect=[false,false,false,false],wind=[false,false],veil=[false,false],boost=[false,false,false,false],wide=[false,false],redirect=[-1,-1],powder=[false,false];
    const pending=actions.slice(); let room=false;
    while(pending.length){
        pending.sort((a,b)=>b.priority-a.priority||orderValue2(b,units,f,wind,room)-orderValue2(a,units,f,wind,room)||(scenario===1?b.slot-a.slot:a.slot-b.slot));
        const a=pending.shift()!,i=a.slot,side=i>>1;
        if(hp[i]<=0||flinch[i])continue;
        if(a.kind==='protect'){protect[i]=true;continue;}
        if(a.kind==='tailwind'){wind[side]=true;continue;}
        if(a.kind==='trickroom'){room=!room;continue;}
        if(a.kind==='veil'){veil[side]=true;continue;}
        if(a.kind==='setup'){boost[i]=true;continue;}
        if(a.kind==='wideguard'){wide[side]=true;continue;}
        if(a.kind==='redirect'){redirect[side]=i;powder[side]=a.id==='ragepowder';continue;}
        let targets=a.targets;
        const red=redirect[1-side];
        if(targets.length===1&&(targets[0]>>1)!==side&&red>=0&&hp[red]>0&&!['stalwart','propellertail'].includes(units[i].ability)&&a.id!=='snipeshot'&&
           !(powder[1-side]&&(units[i].types.includes('Grass')||units[i].ability==='overcoat'||toID(units[i].set.item)==='safetygoggles'))){
            targets=[red];
        }
        for(const j of targets){
            if(protect[j]||hp[j]<=0||(wide[j>>1]&&(a.targets.length>1)))continue;
            if(a.id==='suckerpunch'||a.id==='thunderclap'){
                const response=pending.find(x=>x.slot===j);
                if(!response||!['attack','fakeout'].includes(response.kind)||flinch[j])continue;
            }
            const damage=a.damage[j][(scenario+i)%3]*(veil[j>>1]?2/3:1);
            const sash=hp[j]===1&&(toID(units[j].set.item)==='focussash'||units[j].ability==='sturdy')&&!a.multi;
            hp[j]=Math.max(sash?0.001:0,hp[j]-damage);
            if(a.kind==='fakeout'&&damage>0)flinch[j]=true;
        }
    }
    // Account for lost turn and KO rather than additive utility on a hypothetical attack.
    const loss=(i:number)=>0.55*(1-hp[i])+0.45*Number(hp[i]<=0);
    let value=(loss(2)+loss(3)-loss(0)-loss(1))/2;
    for(let i=0;i<4;i++)if(hp[i]>0&&boost[i])value+=(i<2?1:-1)*0.10;
    const alive=(s:number)=>hp[2*s]+hp[2*s+1]>0;
    for(let s=0;s<2;s++)if(alive(s)){
        let flips=0;
        for(let i=2*s;i<2*s+2;i++)for(let j=2*(1-s);j<2*(1-s)+2;j++){
            if(hp[i]<=0||hp[j]<=0)continue;
            const before=speed2(units[i],f)>speed2(units[j],f);
            const after=room?speed2(units[i],f)*(wind[s]?2:1)<speed2(units[j],f)*(wind[1-s]?2:1):speed2(units[i],f)*(wind[s]?2:1)>speed2(units[j],f)*(wind[1-s]?2:1);
            flips+=Number(after)-Number(before);
        }
        value+=(s===0?1:-1)*(0.035*flips+(veil[s]?0.10:0));
    }
    return value;
}
// Exact-set memoization across repeated simulated matchups; bounded, no battle outcome data.
const openingCaches2=new WeakMap<Dex,{hits:Map<string,number[]>,pairs:Map<string,{score:number,plan:string[]}>}>();
function openingEvaluator2(dex:Dex){
    let caches=openingCaches2.get(dex);
    if(!caches){caches={hits:new Map(),pairs:new Map()};openingCaches2.set(dex,caches);}
    const {hits,pairs:pairCache}=caches;
    function damage(a:Unit,b:Unit,id:string,f:Field2){
        const k=JSON.stringify([a.key,b.key,id,f.weather,f.terrain]);
        const cached=hits.get(k);if(cached)return cached;
        const mv=dex.getMove(id)!;
        let acc=mv.accuracy===true?1:mv.accuracy/100;
        if(mv.id==='blizzard'&&f.weather==='snowscape')acc=1;
        if(['thunder','hurricane'].includes(mv.id)){if(f.weather==='raindance')acc=1;if(f.weather==='sunnyday')acc=.5;}
        if(mv.flags.includes('charge')&&toID(a.set.item)!=='powerherb'&&!(mv.id==='electroshot'&&f.weather==='raindance')&&!(['solarbeam','solarblade'].includes(mv.id)&&f.weather==='sunnyday'))return [0,0,0];
        const r=calculate({species:a.species,set:a.set},{species:b.species,set:b.set},mv.name,f);
        // Three stratified roll/accuracy samples. Native simulation remains the test oracle.
        const v=[0.16,0.5,0.84].map(q=>q>acc?0:r.rolls[Math.floor(q*(r.rolls.length-1))]/r.defenderMaxHP);
        if(v.some(x=>!Number.isFinite(x)))throw Error('bad preview damage');
        if(hits.size>=60000)hits.clear();hits.set(k,v);return v;
    }
    function options(units:Unit[],slot:number,f:Field2):Action2[]{
        const a=units[slot],side=slot>>1,enemy=units.slice(2*(1-side),2*(1-side)+2) as Pair2;
        const options:Action2[]=[];
        function add(id:string,kind:string,p:number,targets:number[],multi=false){
            const damageRolls=units.map((b,j)=>targets.includes(j)||(targets.length===1&&(j>>1)!==side&&!blocked2(b,enemy,f,p)&&(kind!=='fakeout'||fake2(b,enemy,f)))?damage(a,b,id,f):[0,0,0]);
            const rating=targets.reduce((n,j)=>n+(j>>1===side?-1:1)*damageRolls[j].reduce((s,v)=>s+Math.min(1,v)+0.25*Number(v>=1),0)/3,0);
            options.push({slot,id,kind,priority:p,targets,damage:damageRolls,rating:rating+(kind==='fakeout'?.25:0),multi});
        }
        const item=toID(a.set.item),av=item==='assaultvest';
        for(const id of a.moves){
            const m=dex.getMove(id);if(!m)continue;
            const p=m.priority+(m.category==='Status'&&a.ability==='prankster'?1:0)+(m.id==='grassyglide'&&f.terrain==='grassyterrain'&&grounded2(a)?1:0)+(a.ability==='galewings'&&m.type==='Flying'?1:0)+(a.ability==='triage'&&m.flags.includes('heal')?3:0);
            if(m.category==='Status'){
                if(av)continue;
                if(protect2.has(id))add(id,'protect',p,[]);
                else if(id==='tailwind'||id==='trickroom')add(id,id,p,[]);
                else if(id==='auroraveil'&&f.weather==='snowscape')add(id,'veil',p,[]);
                else if(id==='wideguard')add(id,'wideguard',p,[]);
                else if(id==='followme'||id==='ragepowder')add(id,'redirect',p,[]);
                else if(setup2.has(id))add(id,'setup',p,[]);
                continue;
            }
            if(m.spread){
                const ts=[0,1].map(j=>2*(1-side)+j).filter(j=>!blocked2(units[j],enemy,f,p));
                if(m.target==='allAdjacent')ts.push(slot^1);
                if(ts.length)add(id,'attack',p,ts,!!m.multihit);
            }else if(['normal','adjacentFoe','any','randomNormal'].includes(m.target)){
                for(let j=0;j<2;j++)if(!blocked2(enemy[j],enemy,f,p)&&(id!=='fakeout'||fake2(enemy[j],enemy,f)))add(id,id==='fakeout'?'fakeout':'attack',p,[2*(1-side)+j],!!m.multihit);
            }
        }
        // Preserve best action per target, spread, conditional priority, each tactical action.
        const groups=new Map<string,Action2>();
        for(const o of options){
            const k=o.kind==='attack'?o.targets.join(',')+'/'+(o.priority>0?'priority':'normal')+'/'+(['suckerpunch','thunderclap'].includes(o.id)?'conditional':''):o.kind+'/'+o.targets.join(',');
            if(!groups.has(k)||groups.get(k)!.rating<o.rating)groups.set(k,o);
        }
        const result=[...groups.values()].sort((a,b)=>b.rating-a.rating);
        return result.length?result:[{slot,id:'idle',kind:'idle',priority:0,targets:[],damage:units.map(()=>[0,0,0]),rating:0,multi:false}];
    }
    function shortlist(units:Unit[],side:number,f:Field2){
        const a=options(units,2*side,f),b=options(units,2*side+1,f);
        const all=a.flatMap(x=>b.map(y=>({acts:[x,y],rating:x.rating+y.rating}))).sort((x,y)=>y.rating-x.rating);
        const keep=all.slice(0,4);
        // Retain best joint containing each tactical kind/target (and double-targets).
        for(const x of [...a,...b]){
            const k=all.find(q=>q.acts.includes(x));if(k&&!keep.includes(k))keep.push(k);
        }
        return keep.slice(0,10);
    }
    function pairScore(a:Pair2,b:Pair2){
        const k=JSON.stringify([...a,...b].map(u=>u.key));
        const cached=pairCache.get(k);if(cached)return cached;
        const units=[...a,...b];let score=0,plan:string[]=[];
        const fields=fields2(units);
        for(const f of fields){
            const us=shortlist(units,0,f),them=shortlist(units,1,f);
            let best=-Infinity,bestActs:string[]=[];
            // Weight likely pressure, retain every tactical response in a worst-case term.
            const weights=them.map(t=>Math.exp(2*(t.rating-them[0].rating)));
            const sum=weights.reduce((s,x)=>s+x,0);
            for(const x of us){
                const v=them.map(y=>[0,1,2].reduce((s,n)=>s+evaluateTurn2(units,[...x.acts,...y.acts],f,n),0)/3);
                const avg=v.reduce((s,n,j)=>s+n*weights[j],0)/sum;
                const val=.8*avg+.2*Math.min(...v);
                if(val>best){best=val;bestActs=x.acts.map(x=>units[x.slot].species+':'+x.id+'>'+x.targets.map(t=>units[t].species).join('/'));}
            }
            score+=best/fields.length;plan=bestActs;
        }
        const out={score,plan};if(pairCache.size>=25000)pairCache.clear();pairCache.set(k,out);return out;
    }
    return pairScore;
}
function chooseJointPreview2(dex:Dex, mine:Unit[], theirRoutes:Route2[], myRoutes:Route2[], sol:{row:number[],col:number[]}, payoff:number[][],u:number){
    const sampled=sample(sol.row,u), pairScore=openingEvaluator2(dex);
    const pool=new Map<string,{pair:Pair2,weight:number}>();
    const duelCache=new Map<string,number>();
    // Prediction uses only visible sheets and the route distribution, not the actual opposing selection.
    for(let k=0;k<theirRoutes.length;k++){
        const route=theirRoutes[k],ps=pair2(route.units);
        if(!ps.length||sol.col[k]<=0)continue;
        const rates=ps.map(p=>p.reduce((s,a)=>s+mine.reduce((v,b)=>v+duel(dex,a,b,duelCache),0)/Math.max(1,mine.length),0)/2);
        const ws=rates.map(r=>Math.exp(2*r)),sum=ws.reduce((s,w)=>s+w,0);
        ps.forEach((p,j)=>{
            const key=JSON.stringify(p.map(x=>x.key)),old=pool.get(key);
            const weight=0.2/ps.length+0.8*ws[j]/sum;
            pool.set(key,{pair:p,weight:(old?.weight??0)+sol.col[k]*weight});
        });
    }
    const opp=[...pool.values()];
    if(!opp.length)throw Error('no opponent opening support');
    const total=opp.reduce((s,x)=>s+x.weight,0);
    const scoreCache=new Map<string,{score:number,mean:number,tail:number,planned:string[]}>();
    function grade(a:Pair2){
        const key=JSON.stringify(a.map(x=>x.key));const past=scoreCache.get(key);if(past)return past;
        const vals=opp.map(x=>({...pairScore(a,x.pair),weight:x.weight/total})).sort((a,b)=>a.score-b.score);
        const mean=vals.reduce((s,x)=>s+x.weight*x.score,0);
        let mass=0,tail=0;
        for(const x of vals){const w=Math.min(.20-mass,x.weight);tail+=w*x.score;mass+=w;if(mass>=.20-1e-10)break;}
        tail/=mass;
        const result={score:.75*mean+.25*tail,mean,tail,planned:vals.reduce((a,b)=>a.weight>b.weight?a:b).plan};
        scoreCache.set(key,result);return result;
    }
    const rated=myRoutes.map((route,k)=>{
        const leadScores:Lead2[]=[];
        for(let x=0;x<route.units.length;x++)for(let y=x+1;y<route.units.length;y++){
            leadScores.push({pair:[route.bring[x],route.bring[y]],...grade([route.units[x],route.units[y]])});
        }
        leadScores.sort((a,b)=>b.score-a.score);
        const bringValue=payoff[k].reduce((s,v,j)=>s+v*sol.col[j],0);
        return {route,k,leadScores,bringValue,score:0.7*leadScores[0].score+0.3*bringValue};
    });
    const first=rated[sampled],best=rated.reduce((a,b)=>a.score>=b.score?a:b);
    // No forced alternate Mega or diversity: change four/route only on a meaningful joint gain.
    const chosen=best.score-first.score>=.045?best:first;
    return {chosenRoute:chosen.route,bring:chosen.route.bring,leadScores:chosen.leadScores,
        diagnostics:{sampled:sampled,selected:chosen.k,selectedScore:chosen.score,sampledScore:first.score,
            opponentPairs:opp.length,routes:rated.map(r=>({bring:r.route.bring,mega:r.route.mega,score:r.score,bringValue:r.bringValue,best:r.leadScores[0]}))}};
}
