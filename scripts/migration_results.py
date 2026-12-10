"""Run and independently validate the migration's synthetic battle evidence."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess

from fidelity_manifest import battle_manifest
from fidelity_overlay import install as install_fidelity_overlay

ENGINE = Path("champions-lab")
REPORTS = Path("reports/md")
SEEDS = ("md-oracle-a", "md-oracle-b")
RESULTS = {
    "regression": ("native-smoke.json", "native-actions.json", "battle-manifest.json", "regression.json", "calc-coverage.json", "oracle-field.json"),
    "changes": ("changes.json",),
    "battle": ("oracle-a.json", "oracle-b.json", "policy.json", "policy-actions.json", "policy-gate.json"),
}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def load(path):
    return json.loads(path.read_bytes())


def checked_cases(expected, report):
    cases = report["cases"]
    ids = [case["id"] for case in cases]
    require(len(ids) == len(set(ids)), "duplicate mechanics test IDs")
    require(set(ids) == set(expected), "mechanics case IDs do not match the contract")
    require(all(c.get("status") == "passed" and c.get("kind") == "behavior" for c in cases),
            "missing successful behavior probes")


def check_actions(report):
    require(type(report["attempts"]) is int and report["attempts"] > 0
            and type(report["rejected"]) is int and report["rejected"] == 0
            and type(report["defaults"]) is int and 0 <= report["defaults"] <= report["attempts"],
            "invalid native choice telemetry")


def check_battle_evidence(battles, report):
    totals = dict.fromkeys(("attempts", "rejected", "defaults"), 0)
    for battle in battles:
        evidence = battle["evidence"]
        require(evidence["schema"] == "pokeprotocol.native-choices.v1"
                and evidence["selectionVerified"] is True
                and evidence["termination"] == battle["endedBy"]
                and evidence["termination"] in ("win", "tie"), "unverified native selection or termination")
        events = evidence["events"]
        require(events and all(event["accepted"] is True and event["recovered"] is False
                               and event["kind"] in ("accepted", "default") for event in events),
                "native choice rejected, recovered or used a fallback")
        require({event["side"] for event in events if event["request"] == "preview"} == {"p1", "p2"},
                "missing native preview choices")
        totals["attempts"] += len(events)
        totals["rejected"] += sum(not event["accepted"] for event in events)
        totals["defaults"] += sum(event["choice"] == "default" for event in events)
    require(all(report[key] == value for key, value in totals.items()), "aggregate and event telemetry mismatch")


def oracle_summary(contract, out):
    runs = [load(out/name) for name in RESULTS["battle"][:2]]
    require(tuple(x["seed"] for x in runs) == SEEDS, "wrong or repeated oracle seeds")
    pins = {key: contract["engine"][key] for key in ("showdown", "calc")}
    thresholds = contract["requirements"]
    for run in runs:
        require(run["engine"] == pins and run["knownBad"] is False, "oracle engine or mode mismatch")
        compared, exact, within = (run[k] for k in ("compared", "exact", "within1"))
        require(all(type(x) is int for x in (compared, exact, within))
                and compared >= thresholds["minimumComparisonsPerSeed"]
                and 0 <= exact <= within <= compared
                and abs(run["exactRate"] - exact / compared) <= 0.00005
                and exact / compared >= thresholds["minimumExactRate"]
                and within / compared >= thresholds["minimumWithinOneRate"], "damage oracle below configured floor")
    return {"passed": True, "runs": [
        {k: run[k] for k in ("seed", "compared", "exactRate", "within1")} for run in runs
    ]}


def check_stage(contract, out, stage, changes):
    if stage == "regression":
        require(load(out/"battle-manifest.json") == battle_manifest(contract, ENGINE), "battle manifest changed")
        data = load(out/"regression.json")
        require(data["passed"] is True, "inherited regression failed")
        checked_cases(contract["regressionCaseIds"], data)
        smoke = load(out/"native-smoke.json")
        require(smoke["format"] == contract["format"] and smoke["engine"] == contract["engine"]["showdown"]
                and smoke["commanderActivation"] is True and smoke["endedBy"] == "win"
                and type(smoke["invalid"]) is int and smoke["invalid"] == 0, "native smoke failed")
        actions = load(out/"native-actions.json")
        check_actions(actions)
        check_battle_evidence([smoke], actions)
        require(load(out/"calc-coverage.json")["missing"] == [], "calculator coverage is incomplete")
        field = load(out/"oracle-field.json")
        require(field["meta"]["synthetic"] is True and bool(field["teams"])
                and all(t["reg"] == contract["regulation"] for t in field["teams"]), "invalid oracle field")
    if stage == "changes":
        checked_cases(changes, load(out/"changes.json"))
    if stage == "battle":
        require(oracle_summary(contract, out) == load(out/"policy-gate.json"), "oracle summary mismatch")
        policy = load(out/"policy.json")
        battles = policy["battleDetails"]
        require(policy["passed"] is True and type(policy["games"]) is int
                and policy["games"] == len(battles) >= contract["requirements"]["minimumPolicyGames"]
                and {b["seed"] for b in battles} == {f"md-policy-{i}" for i in range(18)}
                and len(battles) == 18
                and all(b["forced"] is (i >= 12) for i, b in enumerate(battles))
                and all(b["activation"] is True for b in battles[12:])
                and all(b["endedBy"] in ("win", "tie")
                        and all(type(b[side]["stats"]["invalid"]) is int and b[side]["stats"]["invalid"] == 0
                                for side in ("p1", "p2")) for b in battles)
                and policy["invalidChoices"] == 0 and policy["turncaps"] == 0, "autonomous policy failed")
        actions = load(out/"policy-actions.json")
        check_actions(actions)
        check_battle_evidence(battles, actions)
    return {name: hashlib.sha256((out/name).read_bytes()).hexdigest() for name in RESULTS[stage]}


def run_stage(contract, out, stage):
    require(out.resolve() == REPORTS.resolve(), "stage runner requires reports/md in the repository root")
    for name in RESULTS[stage]:
        (out/name).unlink(missing_ok=True)

    def node(*args):
        subprocess.run(["node", *args], cwd=ENGINE, check=True)

    install_fidelity_overlay(ENGINE)
    for script in ("md_choice_audit.ts", "md_native_audit.ts", "md_mechanics_audit.ts"):
        shutil.copyfile(Path("scripts")/script, ENGINE/"scripts"/script)
    if stage == "regression":
        (out/"battle-manifest.json").write_text(json.dumps(battle_manifest(contract, ENGINE), sort_keys=True, indent=2)+"\n")
        node("scripts/md_choice_audit.ts", "native")
        node("scripts/md_mechanics_audit.ts", "regression")
        shutil.copyfile(ENGINE/"data/field.json", out/"oracle-field.json")
    if stage == "changes":
        node("scripts/md_mechanics_audit.ts", "changes")
    if stage == "battle":
        shutil.copyfile(out/"oracle-field.json", ENGINE/"data/field.json")
        source = (ENGINE/"test/oracle-calc.ts").read_text()
        anchor = "t.reg === 'M-C'"
        require(source.count(anchor) == 1, "pinned oracle format selector changed")
        oracle = ENGINE/"test/pokeprotocol-migration-oracle.ts"
        with oracle.open("x") as file:
            file.write(source.replace(anchor, "t.reg === 'M-D'"))
        result = ENGINE/"test/runs/oracle-calc.json"
        try:
            for seed, name in zip(SEEDS, RESULTS["battle"][:2], strict=True):
                result.unlink(missing_ok=True)
                node("test/"+oracle.name, "--n", str(contract["requirements"]["minimumComparisonsPerSeed"]),
                     "--seed", seed)
                shutil.copyfile(result, out/name)
        finally:
            oracle.unlink()
        (ENGINE/"data/field.json").unlink()
        (out/"policy-gate.json").write_text(json.dumps(oracle_summary(contract, out), indent=2)+"\n")
        node("scripts/md_choice_audit.ts", "policy")
