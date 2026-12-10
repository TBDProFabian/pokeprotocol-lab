"""Freeze and compare paired policy runs with event/seed-clustered uncertainty."""
import argparse
from collections import defaultdict
from datetime import date
import json
import math
from pathlib import Path
import random

from .replays import FORMAT, SPLITS, claim_events, digest, read_only_output, require

VARIANTS = ("control", "candidate", "aa")
SIDES = ("p1", "p2")


def freeze(field, config):
    require(field["format"] == FORMAT and field["regulation"] == "M-D", "wrong field format")
    split = config["split"]
    require(split in SPLITS, "invalid field split")
    require(set(field["splits"]) == set(SPLITS), "incomplete field split manifest")
    events, ids, builds = {}, set(), {}
    for partition, rows in field["splits"].items():
        for row in rows:
            require(row["id"] not in ids, "duplicate opponent ID")
            ids.add(row["id"])
            for index, key in ((events, row["eventId"]), (builds, row["buildId"])):
                require(isinstance(key, str) and bool(key) and index.setdefault(key, partition) == partition,
                        "event or build leaks across splits")
    for earlier, later in zip(SPLITS, SPLITS[1:]):
        if field["splits"][earlier] and field["splits"][later]:
            require(max(date.fromisoformat(r["date"]) for r in field["splits"][earlier])
                    < min(date.fromisoformat(r["date"]) for r in field["splits"][later]), "field dates overlap")
    require(bool(field["splits"][split]), "empty comparison field")
    declared_observed = field.get("observed") is True
    if declared_observed:
        require(all(field["splits"].values()), "observed final evaluation requires all temporal splits")
    seeds = config["seeds"]
    require(len(seeds) == len(set(seeds)) >= 2 and all(isinstance(s, str) and s for s in seeds),
            "at least two distinct paired seeds are required")
    policies = config["policy_sha256"]
    require(set(policies) == set(VARIANTS) and all(is_hash(v) for v in policies.values())
            and policies["aa"] == policies["control"], "invalid frozen policy identities")
    thresholds = config["thresholds"]
    require(0 < thresholds["minimum_delta"] <= 1 and type(thresholds["minimum_events"]) is int
            and thresholds["minimum_events"] >= 2 and 0 < thresholds["max_p95_ms"] < math.inf,
            "invalid acceptance criteria")
    study = {
        "schema": "pokeprotocol.paired-study.v1", "format": FORMAT, "split": split,
        "field_sha256": digest(field), "field_kind": "observed" if declared_observed else "synthetic",
        "opponents": {r["id"]: r["eventId"] for r in field["splits"][split]},
        "seeds": seeds, "sides": list(SIDES), "policy_sha256": policies,
        "thresholds": thresholds, "metric": "paired_candidate_minus_control",
    }
    if "executables" in config:
        executables = config["executables"]
        require(set(executables) == {"control", "candidate"}
                and all(is_hash(v) for v in executables.values()), "invalid frozen executable IDs")
        study["executables"] = dict(executables)
    return study


def is_hash(value):
    return isinstance(value, str) and len(value) == 64 and all(c in "0123456789abcdef" for c in value)


def mean(values):
    return sum(values) / len(values)


def clustered_interval(groups, draws=4000):
    """Event resampling, then deterministic seed blocks shared by both sides."""
    events = sorted(groups)
    seeds = sorted(groups[events[0]])
    event_means = {event: {seed: mean(groups[event][seed]) for seed in seeds} for event in events}
    effect = mean([mean(list(values.values())) for values in event_means.values()])
    rng = random.Random(0x504F4B45)
    samples = []
    for _ in range(draws):
        selected_events = rng.choices(events, k=len(events))
        selected_seeds = rng.choices(seeds, k=len(seeds))
        samples.append(mean([event_means[event][seed] for event in selected_events for seed in selected_seeds]))
    samples.sort()
    return effect, [samples[int(.025 * draws)], samples[math.ceil(.975 * draws) - 1]]


def evaluate(study, rows):
    require(study["schema"] == "pokeprotocol.paired-study.v1", "wrong preregistration schema")
    expected = {(opponent, seed, side, variant) for opponent in study["opponents"]
                for seed in study["seeds"] for side in SIDES for variant in VARIANTS}
    require(bool(expected), "empty preregistration")
    indexed = {}
    for row in rows:
        key = tuple(row[k] for k in ("opponent", "seed", "side", "variant"))
        require(key in expected and key not in indexed, "unexpected or duplicate paired job")
        require(row["study_sha256"] == digest(study) and row["event"] == study["opponents"][row["opponent"]],
                "field or preregistration mismatch")
        require(row["policy_sha256"] == study["policy_sha256"][row["variant"]], "policy identity mismatch")
        if "executables" in study:
            executable = "control" if row["variant"] == "aa" else row["variant"]
            require(row.get("executable") == study["executables"][executable], "executable identity mismatch")
        require(row["terminal"] in {"win", "tie"}
                and type(row["outcome"]) in (int, float)
                and row["outcome"] in ({.5} if row["terminal"] == "tie" else {0, 1})
                and type(row["invalid_actions"]) is int and row["invalid_actions"] == 0
                and type(row["latency_ms"]) in (int, float) and 0 <= row["latency_ms"] < math.inf
                and is_hash(row["trace_sha256"]), "invalid, unverified or unresolved outcome")
        indexed[key] = row
    require(indexed.keys() == expected, "incomplete paired jobs")
    groups = defaultdict(lambda: defaultdict(list))
    candidate_latency = []
    for opponent, event in study["opponents"].items():
        for seed in study["seeds"]:
            for side in SIDES:
                control, candidate, aa = (indexed[opponent, seed, side, variant] for variant in VARIANTS)
                require(all(control[k] == aa[k] for k in ("trace_sha256", "terminal", "outcome")),
                        "A/A reproducibility check failed")
                groups[event][seed].append(candidate["outcome"] - control["outcome"])
                candidate_latency.append(candidate["latency_ms"])
    effect, interval = clustered_interval(groups)
    candidate_latency.sort()
    p95 = candidate_latency[math.ceil(.95 * len(candidate_latency)) - 1]
    threshold = study["thresholds"]
    qualified = (study["split"] == "holdout" and study["field_kind"] == "observed"
                 and len(groups) >= threshold["minimum_events"] and interval[0] >= threshold["minimum_delta"]
                 and p95 <= threshold["max_p95_ms"])
    report = {
        "study_sha256": digest(study), "field_sha256": study["field_sha256"],
        "field_kind": study["field_kind"], "split": study["split"],
        "results_sha256": digest(sorted(rows, key=lambda r: tuple(r[k] for k in ("opponent", "seed", "side", "variant")))),
        "paired_effect": effect, "clustered_95_interval": interval, "events": len(groups), "jobs": len(rows),
        "candidate_p95_ms": p95, "aa_passed": True, "eligible_for_review": qualified,
    }
    if "executables" in study:
        report["executables"] = dict(study["executables"])
    return report


def main():
    parser = argparse.ArgumentParser()
    steps = parser.add_subparsers(dest="step", required=True)
    prepare = steps.add_parser("freeze")
    prepare.add_argument("field", type=Path)
    prepare.add_argument("config", type=Path)
    prepare.add_argument("output", type=Path)
    compare = steps.add_parser("evaluate")
    compare.add_argument("study", type=Path)
    compare.add_argument("results", type=Path)
    compare.add_argument("output", type=Path)
    compare.add_argument("--holdout-ledger", type=Path)
    args = parser.parse_args()
    if args.step == "freeze":
        read_only_output(args.output, freeze(json.loads(args.field.read_text()), json.loads(args.config.read_text())))
        return
    study = json.loads(args.study.read_text())
    if study["split"] == "holdout":
        # Claim the events before reading outcomes. A failed evaluation also consumes the blind assessment.
        claim_events(args.holdout_ledger, study["opponents"].values(), digest(study))
    rows = [json.loads(line) for line in args.results.read_text().splitlines() if line.strip()]
    read_only_output(args.output, evaluate(study, rows))


if __name__ == "__main__":
    main()
