"""Immutable, public-only M-D replay corpus and lead calibration."""
import argparse
from collections import Counter
from datetime import date
from hashlib import sha256
from itertools import combinations
import json
import math
from pathlib import Path
import re

FORMAT = "gen9championsvgc2026regmd"
SPLITS = ("training", "development", "holdout")
MD_TIERS = {
    FORMAT, FORMAT+"bo3", FORMAT+"ots",
    "[Gen 9 Champions] VGC 2026 Reg M-D",
    "[Gen 9 Champions] VGC 2026 Reg M-D (Bo3)",
}
SIDE = re.compile(r"^(p[12])([ab]): ")
IDENTIFIER = re.compile(r"^[A-Za-z0-9._-]{1,128}$")


def digest(value):
    return sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read_only_output(path, value):
    with Path(path).open("x", encoding="utf-8") as handle:
        json.dump(value, handle, sort_keys=True, indent=2, allow_nan=False)
        handle.write("\n")


def claim_events(ledger, events, study_hash):
    require(ledger is not None and ledger.is_dir(), "holdout requires a durable ledger")
    claims = [ledger / f'{digest([FORMAT,event])}.json' for event in sorted(set(events))]
    require(not any(path.exists() for path in claims), "a holdout event has already been evaluated")
    for path in claims:
        read_only_output(path, {"study_sha256": study_hash, "scope": "one blind final evaluation per event"})


def species(details):
    return details.split(",", 1)[0]


def parse_public_protocol(raw):
    teams = {"p1": [], "p2": []}
    active = {"p1": {}, "p2": {}}
    leads = {"p1": [], "p2": []}
    doubles = False
    opened = False
    terminal = False
    turn = 0
    decisions = []
    pending = None
    unhandled = set()
    for line in raw.splitlines():
        if not line.startswith("|"):
            continue
        _, tag, *fields = line.split("|")
        if tag in {"split", "request"}:
            raise ValueError("private or mixed-visibility protocol cannot enter public corpus")
        if terminal:
            continue
        if tag == "gametype":
            require(fields == ["doubles"], "public protocol is not doubles")
            doubles = True
        if tag == "tier":
            require(len(fields) == 1 and fields[0] in MD_TIERS, "public protocol tier differs from M-D")
        if tag == "poke" and not opened:
            side, details, *_ = fields
            teams[side].append(species(details))
        if tag == "start":
            require(not opened, "duplicate start")
            opened = True
        if not opened:
            continue
        if tag in {"win", "tie"}:
            terminal = True
        elif tag in {"switch", "drag", "replace", "detailschange", "-formechange", "faint"}:
            match = SIDE.match(fields[0])
            require(match is not None, "invalid active slot")
            side, slot = match.groups()
            if tag == "faint":
                active[side].pop(slot, None)
                continue
            name = species(fields[1])
            active[side][slot] = name
            if turn == 0 and tag == "switch":
                leads[side].append(name)
        elif tag == "turn":
            next_turn = int(fields[0])
            require(next_turn == turn + 1, "noncontiguous turn history")
            turn = next_turn
            pending = {
                "turn": turn,
                "active": {side: dict(slots) for side, slots in active.items()},
                "unknown": ["unrevealed_bench", "stat_points", "legal_joint_actions", "hidden_effects"],
                "observed_move_executions": [],
            }
            decisions.append(pending)
        elif tag == "move" and pending is not None:
            match = SIDE.match(fields[0])
            if match:
                side, slot = match.groups()
                pending["observed_move_executions"].append({"side": side, "slot": slot, "move": fields[1]})
        elif tag and tag not in {"upkeep", "t:", "inactive", "inactiveoff"}:
            unhandled.add(tag)
    require(doubles and opened and terminal and turn > 0, "incomplete replay")
    for side in teams:
        require(len(teams[side]) == len(set(teams[side])) == 6, "expected six distinct public preview species")
        require(len(leads[side]) == len(set(leads[side])) == 2 and set(leads[side]) <= set(teams[side]),
                "opening leads cannot be uniquely mapped to preview")
    return {"teams": teams, "leads": leads, "turns": decisions, "unhandled_tags": sorted(unhandled)}


def build_corpus(manifest_path):
    manifest_path = Path(manifest_path)
    manifest = json.loads(manifest_path.read_text())
    require(manifest["format"] == FORMAT, "wrong regulation")
    train_end, development_end = (date.fromisoformat(manifest[k]) for k in ("train_end", "development_end"))
    require(train_end < development_end, "invalid split dates")
    groups = {s: [] for s in SPLITS}
    owners = {}
    ids = set()
    hashes = set()
    battles = set()
    for row in sorted(manifest["replays"], key=lambda r: r["id"]):
        require(row["format"] == FORMAT and row["source_kind"] in {"public", "consented", "synthetic"},
                "bad source provenance or format")
        require(isinstance(row["source"], str) and bool(row["source"].strip()), "missing source reference")
        require(isinstance(row["id"], str) and IDENTIFIER.fullmatch(row["id"]) and row["id"] not in ids,
                "missing or duplicate replay ID")
        require(row["visibility"] == "public-protocol", "expected public-only input")
        timestamp = date.fromisoformat(row["date"])
        label = "training" if timestamp <= train_end else "development" if timestamp <= development_end else "holdout"
        require(isinstance(row["participants"], list) and len(row["participants"]) == 2
                and len(set(row["participants"])) == 2, "expected two distinct pseudonymous participants")
        for kind, key in [("event", row["event"]), *(("player", p) for p in row["participants"])]:
            require(isinstance(key, str) and IDENTIFIER.fullmatch(key), "invalid event or participant identifier")
            require(owners.setdefault((kind, key), label) == label, f"{kind} spans replay splits")
        root = manifest_path.resolve().parent
        path = (root / row["file"]).resolve()
        require(path.is_relative_to(root), "replay file must be local to the manifest")
        raw = path.read_bytes()
        content_hash = sha256(raw).hexdigest()
        require(content_hash == row["sha256"] and content_hash not in hashes, "replay hash mismatch or duplicate")
        ids.add(row["id"])
        hashes.add(content_hash)
        parsed = parse_public_protocol(raw.decode("utf-8"))
        game_signature = digest(parsed)
        require(game_signature not in battles, "duplicated observed battle despite different raw content")
        battles.add(game_signature)
        groups[label].append({
            **{key: row[key] for key in ("id", "event", "date", "participants", "source", "source_kind", "sha256")},
            **parsed,
        })
    require(all(groups.values()), "training, development and holdout all need evidence")
    return {
        "schema": "pokeprotocol.public-replay-corpus.v1", "format": FORMAT,
        "train_end": manifest["train_end"], "development_end": manifest["development_end"], "splits": groups,
    }


def lead_scores(team, counts):
    return sorted(
        ((sum(math.log((counts.get(s, [0, 0])[0] + 1) / (counts.get(s, [0, 0])[1] + 3)) for s in pair), pair)
         for pair in combinations(sorted(team), 2)),
        key=lambda candidate: (-candidate[0], candidate[1]),
    )


def fit(corpus):
    eligible, observed = Counter(), Counter()
    for replay in corpus["splits"]["training"]:
        for side in ("p1", "p2"):
            eligible.update(replay["teams"][side])
            observed.update(replay["leads"][side])
    return {
        "schema": "pokeprotocol.lead-calibration.v1", "format": FORMAT,
        "training_sha256": digest(corpus["splits"]["training"]),
        "counts": {p: [observed[p], eligible[p]] for p in sorted(eligible)},
        "training_sources": sorted({r["source_kind"] for r in corpus["splits"]["training"]}),
    }


def calibrate(corpus, model, split):
    require(split in ("development", "holdout"), "choose development or held-out calibration")
    require(model == fit(corpus), "unexpected model or training corpus drift")
    scores = []
    for replay in corpus["splits"][split]:
        for side in ("p1", "p2"):
            ranked = lead_scores(replay["teams"][side], model["counts"])
            observed = tuple(sorted(replay["leads"][side]))
            rank = next(i for i, (_, pair) in enumerate(ranked, 1) if pair == observed)
            scores.append(rank)
    return {
        "scope": "public human lead imitation only", "split": split,
        "source_kinds": sorted({r["source_kind"] for r in corpus["splits"][split]}),
        "sample": len(scores), "top1": sum(s == 1 for s in scores) / len(scores),
        "top3": sum(s <= 3 for s in scores) / len(scores),
        "uniform_top1_reference": 1 / 15,
        "mean_reciprocal_rank": sum(1 / s for s in scores) / len(scores),
    }


def main():
    parser = argparse.ArgumentParser()
    steps = parser.add_subparsers(dest="step", required=True)
    for step in ("build", "fit", "calibrate"):
        command = steps.add_parser(step)
        command.add_argument("input", type=Path)
        command.add_argument("output", type=Path)
        if step == "calibrate":
            command.add_argument("--model", type=Path, required=True)
            command.add_argument("--holdout-ledger", type=Path)
            command.add_argument("--split", choices=("development", "holdout"), default="development")
    args = parser.parse_args()
    if args.step == "build":
        output = build_corpus(args.input)
    else:
        corpus = json.loads(args.input.read_text())
        if args.step == "fit":
            output = fit(corpus)
        else:
            model = json.loads(args.model.read_text())
            if args.split == "holdout":
                claim_events(args.holdout_ledger, (row["event"] for row in corpus["splits"]["holdout"]), digest(model))
            output = calibrate(corpus, model, args.split)
    read_only_output(args.output, output)


if __name__ == "__main__":
    main()
