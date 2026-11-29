#!/usr/bin/env python3
"""M-C scratch Golisopod postselection blind benchmark and championship matchups."""
from __future__ import annotations
from datetime import datetime, timezone
import json
import traceback
import sys
from evolve import ROOT, OUT as EVO, run_cli, checked_rate, read_mega_usage, parse_team, exclusive_mega_golisopod
from pre_md_audit import validate_roster

OUT=ROOT/"reports"/"scratch-mc-final"
OLD=ROOT/"teams"/"golisopod-current.txt"
NFIELD=320
NMATCH=60
NHEAD=100
NSEARCH=12

def save(name,value):
    OUT.mkdir(parents=True,exist_ok=True)
    (OUT/name).write_text(json.dumps(value,indent=2,ensure_ascii=False),encoding="utf8")

def pct(v):
    return f"{v*100:.1f}%" if isinstance(v,(float,int)) else "n/a"

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    manifest={"status":"running","started_at":datetime.now(timezone.utc).isoformat(),
              "format":"gen9championsvgc2026regmc",
              "provenance":"Three new seed teams; archived roster loaded ONLY after the champion was frozen"}
    save("manifest.json",manifest)
    try:
        prior=json.loads((EVO/"manifest.json").read_text(encoding="utf8"))
        if prior.get("status")!="completed":
            raise RuntimeError("Scratch evolution incomplete; no champion to benchmark")
        fresh=EVO/"best.txt"
        raw=fresh.read_text(encoding="utf8")
        roster=validate_roster(raw)
        if not exclusive_mega_golisopod(parse_team(raw)):
            raise RuntimeError("Scratch champion violates exclusive Golisopite")
        (OUT/"scratch-frozen-best.txt").write_text(raw,encoding="utf8")
        manifest["frozen_champion"]=prior["best_team"]
        manifest["frozen_species"]=roster["species"]
        save("manifest.json",manifest)
        for team in (fresh,OLD):
            v=run_cli("validate",team)
            if v.get("ok") is not True:
                raise RuntimeError("M-C legality failed for "+str(team)+": "+str(v.get("problems")))
        comparisons={}
        for label,team in (("Scratch cold-start",fresh),("Archived previous champion",OLD)):
            print("POST-FREEZE FIELD",label,flush=True)
            result=run_cli("field",team,"--n",NFIELD,"--player","heuristic",
                           "--seed","scratch-mc-2026|POST-FREEZE-FIELD")
            w=checked_rate(result,"winRate",NFIELD)
            usage=read_mega_usage(result,required=True)
            comparisons[label]={"rate":w,"usage":usage}
            save(label.lower().replace(" ","-")+"-field.json",result)
        h=run_cli("sim",fresh,OLD,"--n",NHEAD,"--player","heuristic",
                  "--seed","scratch-mc-2026|FROZEN-H2H","--logs",4)
        head=checked_rate(h,"winRateA",NHEAD)
        save("head-to-head.json",h)
        matchups={}
        warnings=[]
        try:
            from final_sun_guard import opponents
            oppos,provenance=opponents()
            manifest["ots_provenance"]=provenance
            for i,(name,path) in enumerate(oppos.items()):
                if run_cli("validate",path).get("ok") is not True:
                    raise RuntimeError("Invalid registered opponent: "+name)
                matchups[name]={}
                for label,team in (("Scratch cold-start",fresh),("Archived previous champion",OLD)):
                    print("POST-FREEZE OTS",name,label,flush=True)
                    v=run_cli("sim",team,path,"--n",NMATCH,"--player","heuristic",
                              "--seed",f"scratch-mc|OTS-{i}","--logs",3)
                    matchups[name][label]=checked_rate(v,"winRateA",NMATCH)
                    save(f"ots-{i}-{label.replace(' ','-').lower()}.json",v)
            for i,(name,path) in enumerate(list(oppos.items())[:2]):
                print("SEARCH AI",name,flush=True)
                v=run_cli("sim",fresh,path,"--n",NSEARCH,"--player","search",
                          "--seed",f"scratch-mc|search-{i}","--logs",2)
                matchups[name]["Scratch search AI"]=checked_rate(v,"winRateA",NSEARCH)
                save(f"search-{i}.json",v)
        except Exception as exc:
            warnings.append("Exact OTS additional tests incomplete: "+str(exc))
        save("postfreeze-results.json",{"field":comparisons,"headtohead":head,"ots":matchups,
                                        "warnings":warnings})
        lines=["# M-C cold-start Mega Golisopod final exam","",
               "No archived roster used in training, mutations or promotion. Previous champion loaded AFTER the new champion was frozen.","",
               "## New independent common-seed holdout","",
               "| Team | Wins/N | Win rate (sim) | Golisopod bring | Actual Golisopod Mega use |",
               "|---|---:|---:|---:|---:|"]
        for label,rec in comparisons.items():
            w,u=rec["rate"],rec["usage"]
            lines.append(f"| {label} | {w['wins']}/{w['n']} | {pct(w['rate'])} | {pct(u['golisopod_brought'])} | {pct(u['mega_evolved_in'])} |")
        lines+=["",f"Head to head scratch vs archived: {head['wins']}/{head['n']} = {pct(head['rate'])} simulated wins.","",
                "## Tournament winner pressure tests","",
                "| Opponent | Scratch heuristic | Archived heuristic | Scratch search AI |",
                "|---|---|---|---|"]
        for name,rows in matchups.items():
            def fmt(row):
                return f"{row['wins']}/{row['n']} ({pct(row['rate'])})" if row else "-"
            lines.append(f"| {name} | {fmt(rows.get('Scratch cold-start'))} | {fmt(rows.get('Archived previous champion'))} | {fmt(rows.get('Scratch search AI'))} |")
        lines+=["","## Interpretation","",
                "- M-C-only engine and opponents. These are AI simulations, not human tournament results.",
                "- The previous team is a blind comparator only, not a parent or mutation donor.",
                "- Champion frozen before independent holdout and benchmark.",
                "- No candidate is declared objectively superior from small or highly correlated samples."]
        lines.extend("- "+w for w in warnings)
        lines+=["","## Frozen Showdown export","", "~~~",raw.rstrip(),"~~~",""]
        (OUT/"summary.md").write_text("\n".join(lines),encoding="utf8")
        manifest.update({"status":"completed","completed_at":datetime.now(timezone.utc).isoformat(),
                         "field":comparisons,"head_to_head_rate":head["rate"],"warnings":warnings})
        save("manifest.json",manifest)
        print("SCRATCH_MC_FINAL",json.dumps({
              "new_rate":comparisons["Scratch cold-start"]["rate"]["rate"],
              "old_rate":comparisons["Archived previous champion"]["rate"]["rate"],
              "mega_use":comparisons["Scratch cold-start"]["usage"]["mega_evolved_in"],
              "h2h":head["rate"]}),flush=True)
    except Exception as exc:
        manifest["status"]="failed"
        manifest["error"]=str(exc)
        save("manifest.json",manifest)
        traceback.print_exc()
        sys.exit(1)

if __name__=="__main__":main()
