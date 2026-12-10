#!/usr/bin/env python3
"""Regulation-neutral migration gate receipts. Bind each receipt to inputs; fail closed."""
import argparse, hashlib, json, sys, uuid
from subprocess import SubprocessError
from fidelity_manifest import dex_manifest, file_digest
from migration_compile import compile_calculator, verify_installed
from migration_results import RESULTS, check_stage, checked_cases, run_stage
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
    checked_cases(expected_cases(delta),report)
def compile_receipt(contract,out):
    require_prior(contract,out,"compile")
    destination=out/"gate-compile.json"
    destination.unlink(missing_ok=True)
    run_id=load(out/"gate-database.json")["runId"]
    evidence=compile_calculator(contract,install=True)
    need(run_id==load(out/"gate-database.json")["runId"],"database receipt changed during compilation")
    save(destination,{"stage":"compile","passed":True,"format":contract["format"],
        "fingerprint":fingerprint(contract),"runId":run_id,
        "evidence":evidence})

def require_prior(contract,out,stage):
    for key in STAGES[:STAGES.index(stage)]:
        d=load(out/("gate-"+key+".json"))
        need(d["passed"] and d["fingerprint"]==fingerprint(contract) and d["stage"]==key
             and d["runId"]==load(out/"gate-database.json")["runId"],"stale or failed "+key)
        if key in RESULTS:
            need(d["priorReceipts"]==prior_hashes(out,key),"prior receipts changed: "+key)
            verify_results(contract,out,key,d)
def prior_hashes(out,stage):
    return {key:hashlib.sha256((out/("gate-"+key+".json")).read_bytes()).hexdigest()
            for key in STAGES[:STAGES.index(stage)]}
def result_hashes(contract,out,stage):
    return check_stage(contract,out,stage,expected_cases(load(contract["release"])))
def verify_results(contract,out,stage,record):
    need(record["results"]==result_hashes(contract,out,stage),"result hashes changed: "+stage)
def receipt(contract,out,stage):
    raise ValueError("use verify or compile or run to execute the stage")
def execute(contract,out,stage):
    need(stage in RESULTS,"run requires a battle evidence stage")
    require_prior(contract,out,stage)
    run_id=load(out/"gate-database.json")["runId"]
    destination=out/("gate-"+stage+".json")
    destination.unlink(missing_ok=True)
    (out/"migration-certification.json").unlink(missing_ok=True)
    inputs=fingerprint(contract)
    prior=prior_hashes(out,stage)
    run_stage(contract,out,stage)
    require_prior(contract,out,stage)
    need(inputs==fingerprint(contract) and prior==prior_hashes(out,stage),"stage inputs changed during execution")
    results=result_hashes(contract,out,stage)
    need(run_id==load(out/"gate-database.json")["runId"],"database receipt changed during execution")
    save(destination,{"stage":stage,"passed":True,"fingerprint":fingerprint(contract),
        "format":contract["format"],"at":datetime.now(timezone.utc).isoformat(),"runId":run_id,"priorReceipts":prior,"results":results})
def verify(contract,out):
    (out/"migration-certification.json").unlink(missing_ok=True)
    (out/"gate-database.json").unlink(missing_ok=True)
    need(tuple(contract["required"])==STAGES,"invalid stage sequence")
    delta=load(contract["release"]);dex=load(contract["dex"]);v=load(contract["dexValidation"]);field=load(contract["seedField"])
    need(v["status"]=="passed" and delta["format"]==dex["meta"]["format"]==v["format"]==field["format"]==contract["format"],"format mismatch")
    need(v["showdownCommit"]==delta["sources"]["showdownCommit"]==contract["engine"]["showdown"]==dex["meta"]["pins"]["showdown"]["commit"],"engine pin mismatch")
    for key in ("species","moves","abilities","items"):
        ids=[x["id"] for x in dex[key]]
        need(len(ids)==len(set(ids)),"duplicate "+key)
    need(field["observed"] is False,"synthetic field mislabeled")
    need(any(x["holdout"] for x in field["teams"]) and any(not x["holdout"] for x in field["teams"]),"holdout missing")
    manifest=out/"dex-manifest.json"
    save(manifest,dex_manifest(dex))
    save(out/"gate-database.json",{"dexManifestSha256":file_digest(manifest),"stage":"database","passed":True,
        "fingerprint":fingerprint(contract),"format":contract["format"],"runId":uuid.uuid4().hex})
def promote(contract,out):
    destination=out/"migration-certification.json"
    destination.unlink(missing_ok=True)
    run_id=load(out/"gate-database.json")["runId"]
    for stage in STAGES:
        d=load(out/("gate-"+stage+".json"))
        need(d["stage"]==stage and d["passed"] and d["fingerprint"]==fingerprint(contract) and d["runId"]==run_id,"not certified: "+stage)
    claimed=load(out/"gate-compile.json")["evidence"]
    reproduced=compile_calculator(contract,install=False)
    need(reproduced==claimed and verify_installed(reproduced["outputs"]),"compile evidence mismatch")
    database=load(out/"gate-database.json")
    manifest=out/"dex-manifest.json"
    need(database["dexManifestSha256"]==file_digest(manifest) and load(manifest)==dex_manifest(load(contract["dex"])),
         "dex manifest changed")
    require_prior(contract,out,"battle")
    battle=load(out/"gate-battle.json")
    need(battle["priorReceipts"]==prior_hashes(out,"battle"),"prior receipts changed: battle")
    verify_results(contract,out,"battle",battle)
    save(destination,{"passed":True,"format":contract["format"],"fingerprint":fingerprint(contract),"stages":list(STAGES),"scope":contract["scope"],
        "runId":run_id,"dexManifestSha256":file_digest(manifest),
        "battleManifestSha256":file_digest(out/"battle-manifest.json"),"resultReceipts":{stage:hashlib.sha256((out/("gate-"+stage+".json")).read_bytes()).hexdigest() for stage in RESULTS},
        "compileReceiptSha256":hashlib.sha256((out/"gate-compile.json").read_bytes()).hexdigest()})
def main():
    p=argparse.ArgumentParser();p.add_argument("action",choices=["verify","compile","run","receipt","promote"]);p.add_argument("contract",type=Path);p.add_argument("out",type=Path);p.add_argument("stage",nargs="?",choices=STAGES)
    a=p.parse_args();c=load(a.contract)
    if a.action=="verify":verify(c,a.out)
    elif a.action=="compile":compile_receipt(c,a.out)
    elif a.action=="run":execute(c,a.out,a.stage)
    elif a.action=="promote":promote(c,a.out)
    else:need(a.stage is not None,"stage required");receipt(c,a.out,a.stage)
if __name__=="__main__":
    try:main()
    except (ValueError,KeyError,OSError,SubprocessError) as e:sys.exit("MIGRATION BLOCKED: "+str(e))
