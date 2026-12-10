"""Compare independently captured retail observations with pinned simulator traces."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import re


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def corpus(rows, origin, panel):
    indexed = {}
    for row in rows:
        require(row["origin"] == origin and row["format"] == panel["format"], "wrong observation origin or format")
        require(isinstance(row["sampleId"], str) and row["sampleId"].strip(), "missing capture sample ID")
        require(isinstance(row["source"], str) and row["source"].strip(), "missing capture provenance")
        require(re.fullmatch("[0-9a-f]{64}", row["sourceSha256"]), "missing capture source digest")
        require(row["stratum"] in panel["strata"], "unknown capture stratum")
        require(isinstance(row["scenario"], dict) and row["scenario"], "missing scenario inputs")
        key = row["stratum"], row["sampleId"]
        require(key not in indexed, "duplicate observation")
        if origin == "retail":
            require(row["independent"] is True, "retail evidence must be independently sourced")
        indexed[key] = row
    return indexed


def compare(panel, retail, simulator, engine):
    by_retail = corpus(retail, "retail", panel)
    by_sim = corpus(simulator, "simulator", panel)
    require(by_retail.keys() == by_sim.keys(), "unpaired observations")
    for key, row in by_retail.items():
        sim = by_sim[key]
        require(canonical(row["scenario"]) == canonical(sim["scenario"]), "paired scenario inputs differ")
        require(sim["engine"] == engine and row["sourceSha256"] != sim["sourceSha256"],
                "wrong simulator pins or shared capture provenance")

    results = {}
    alpha = (1 - panel["confidence"]) / len(panel["strata"])
    for name, rule in panel["strata"].items():
        pairs = [(row, by_sim[key]) for key, row in by_retail.items() if key[0] == name]
        size = len(pairs)
        result = {"samples": size, "minimum": rule["minimum"], "status": "insufficient"}
        if rule["kind"] == "exact":
            mismatches = [a["sampleId"] for a, b in pairs if canonical(a["outcome"]) != canonical(b["outcome"])]
            result["mismatches"] = sorted(mismatches)
            if mismatches or size >= rule["minimum"]:
                result["status"] = "failed" if mismatches else "passed"
        elif rule["kind"] == "distribution":
            # Compare one preregistered matchup per distribution. Capture and simulator rolls
            # must be independently drawn within that matchup.
            require(len({digest(a["scenario"]) for a, _ in pairs}) <= 1, "distribution inputs vary inside a stratum")
            bins = {canonical(value) for value in rule["bins"]}
            observed = Counter(canonical(a["outcome"]) for a, _ in pairs)
            predicted = Counter(canonical(b["outcome"]) for _, b in pairs)
            require((observed.keys() | predicted.keys()) <= bins, "outcome outside preregistered bins")
            if size:
                tv = sum(abs(observed[category] - predicted[category]) for category in bins) / (2 * size)
                # Union bound on the sup over the finite support's subsets, for both samples.
                radius = 2 * math.sqrt((len(bins) * math.log(2) + math.log(4 / alpha)) / (2 * size))
                lower, upper = max(0, tv - radius), min(1, tv + radius)
                result.update(totalVariation=tv, lower=lower, upper=upper)
                if size >= rule["minimum"]:
                    tolerance = rule["tolerance"]
                    result["status"] = "passed" if upper <= tolerance else "failed" if lower > tolerance else "inconclusive"
        else:
            raise ValueError("unknown stratum rule")
        results[name] = result
    return {"schema": "pokeprotocol.retail-fidelity-result.v1", "format": panel["format"],
            "panelSha256": digest(panel), "engine": engine, "retailSha256": digest(retail),
            "simulatorSha256": digest(simulator), "strata": results,
            "passed": all(row["status"] == "passed" for row in results.values())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("panel", "retail", "simulator", "contract"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()

    def load(path):
        return json.loads(path.read_bytes())

    panel = load(args.panel)
    contract = load(args.contract)
    require(panel["format"] == contract["format"], "panel and engine format differ")
    result = compare(panel, load(args.retail), load(args.simulator), contract["engine"])
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
