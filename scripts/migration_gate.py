#!/usr/bin/env python3
"""Regulation-neutral migration gate receipts. Bind each receipt to inputs; fail closed."""
import argparse, hashlib, json, sys
from pathlib import Path
from datetime import datetime, timezone
STAGES=("database","compile","regression","changes","battle")
def load(p): return json.loads(Path(p).read_text())
def need(condition,message):
    if not condition: raise ValueError(message)
def fingerprint(contract):
    paths=[contract[k] for k in ("release","dex","dexValidation","seedField")]+contract.get("codeInputs",[])
    payload={"contract":contract,"inputs":{p:hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in paths}}
    return hashlib.sha256(json.dumps(payload,sort_keys=True).encode()).hexdigest()
def save(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(data,indent=2)+"\n")
def expected_cases(delta):
    return sorted(set(["item:"+x["name"] for x in delta["items"]]+
        ["move:"+n for n in delta["newMoves"]]+["move:"+x["name"] for x in delta["moveChanges"]]+
        ["ability:"+n for n in delta["newAbilities"]]+["ability:"+x["name"] for x in delta["abilityChanges"]]))
def verify_coverage(delta,report):
    cases=report["cases"]
    ids=[x["id"] for x in cases]
    need(len(ids)==len(set(ids)),"duplicate mechanics test IDs")
    passed={x["id"] for x in cases if x.get("status")=="passed" and x.get("kind")=="behavior"}
    missing=set(expected_cases(delta))-passed
    need(not missing,"missing successful behavior probes: "+", ".join(sorted(missing)))
def require_prior(contract,out,stage):
    for key in STAGES[:STAGES.index(stage)]:
        d=load(out/("gate-"+key+".json"))
        need(d["passed"] and d["fingerprint"]==fingerprint(contract) and d["stage"]==key,"stale or failed "+key)
def receipt(contract,out,stage):
    require_prior(contract,out,stage)
    if stage=="regression":
        d=load(out/"regression.json")
        need(d["passed"] and len(d["cases"])>=4,"regression probes failed or missing")
        n=load(out/"native-smoke.json")
        need(n["format"]==contract["format"] and n["commanderActivation"] and n["endedBy"]=="win","native smoke failed")
    if stage=="changes":
        d=load(out/"changes.json")
        verify_coverage(load(contract["release"]),d)
    if stage=="battle":
        d=load(out/"policy-gate.json")
        r=contract["requirements"]
        need(d["passed"] and len(d["runs"])>=2,"damage oracle failed")
        for x in d["runs"]:
            need(x["compared"]>=r["minimumComparisonsPerSeed"] and x["exactRate"]>=r["minimumExactRate"] and x["within1"]/x["compared"]>=r["minimumWithinOneRate"],"damage oracle below configured floor")
        p=load(out/"policy.json")
        need(p["passed"] and p["games"]>=r["minimumPolicyGames"] and p["invalidChoices"]==0 and p["turncaps"]==0,"autonomous policy failed")
    save(out/("gate-"+stage+".json"),{"stage":stage,"passed":True,"fingerprint":fingerprint(contract),"format":contract["format"],"at":datetime.now(timezone.utc).isoformat()})
def verify(contract,out):
    need(tuple(contract["required"])==STAGES,"invalid stage sequence")
    delta=load(contract["release"]);dex=load(contract["dex"]);v=load(contract["dexValidation"]);field=load(contract["seedField"])
    need(v["status"]=="passed" and delta["format"]==dex["meta"]["format"]==v["format"]==field["format"]==contract["format"],"format mismatch")
    need(v["showdownCommit"]==delta["sources"]["showdownCommit"]==contract["engine"]["showdown"]==dex["meta"]["pins"]["showdown"]["commit"],"engine pin mismatch")
    for key in ("species","moves","abilities","items"):
        ids=[x["id"] for x in dex[key]]
        need(len(ids)==len(set(ids)),"duplicate "+key)
    need(field["observed"] is False,"synthetic field mislabeled")
    need(any(x["holdout"] for x in field["teams"]) and any(not x["holdout"] for x in field["teams"]),"holdout missing")
    receipt(contract,out,"database")
def promote(contract,out):
    for stage in STAGES:
        d=load(out/("gate-"+stage+".json"))
        need(d["stage"]==stage and d["passed"] and d["fingerprint"]==fingerprint(contract),"not certified: "+stage)
    save(out/"migration-certification.json",{"passed":True,"format":contract["format"],"fingerprint":fingerprint(contract),"stages":list(STAGES),"scope":contract["scope"]})
def main():
    p=argparse.ArgumentParser();p.add_argument("action",choices=["verify","receipt","promote"]);p.add_argument("contract",type=Path);p.add_argument("out",type=Path);p.add_argument("stage",nargs="?",choices=STAGES)
    a=p.parse_args();c=load(a.contract)
    if a.action=="verify":verify(c,a.out)
    elif a.action=="promote":promote(c,a.out)
    else:need(a.stage is not None,"stage required");receipt(c,a.out,a.stage)
if __name__=="__main__":
    try:main()
    except (ValueError,KeyError,FileNotFoundError) as e:sys.exit("MIGRATION BLOCKED: "+str(e))
