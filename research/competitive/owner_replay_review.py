"""Analyze verified owner replay exports locally without rendering or executing HTML."""
import argparse
from collections import Counter
from hashlib import sha256
import json
import os
from pathlib import Path
import re

from .replays import MD_TIERS, SIDE, digest, parse_public_protocol, require

LOG = re.compile(r'<script\b[^>]*class="battle-log-data"[^>]*>(.*?)</script\s*>', re.S | re.I)


def review_protocol(raw):
    public = parse_public_protocol(raw)
    tiers = [line.split("|", 2)[2] for line in raw.splitlines() if line.startswith("|tier|")]
    require(len(tiers) == 1 and tiers[0] in MD_TIERS, "expected one verified M-D protocol tier")
    seen = {"p1": {}, "p2": {}}
    selected = {"p1": set(), "p2": set()}
    active = {}
    events, decision = [], []
    turn = 0
    for line in raw.splitlines():
        if not line.startswith("|"):
            continue
        _, tag, *fields = line.split("|")
        if tag == "turn":
            turn = int(fields[0])
            decision.append({"turn": turn, "eventCount": len(events),
                             "active": dict(active),
                             "unknown": ["unrevealed_bench", "stat_points", "private_requests",
                                         "legal_joint_actions", "hidden_choices"]})
        elif tag in {"win", "tie"}:
            events.append({"turn": turn, "kind": "terminal", "result": tag})
            break
        elif tag in {"switch", "drag", "replace", "detailschange", "-formechange",
                     "-mega", "move", "faint", "-activate"} and fields:
            match = SIDE.match(fields[0])
            if match is None:
                continue
            side, slot = match.groups()
            position = side + slot
            # A public nickname is used solely as an in-memory slot identity.
            name = fields[0].split(": ", 1)[1]
            event = {"turn": turn, "side": side, "slot": slot, "kind": tag}
            if tag in {"switch", "drag", "replace", "detailschange", "-formechange"}:
                species = fields[1].split(",", 1)[0]
                if tag in {"switch", "drag", "replace"}:
                    selected[side].add(name)
                    event["departure"] = active.get(position)
                seen[side][name] = species
                active[position] = species
                event["species"] = species
            else:
                event["species"] = seen[side].get(name)
                if tag in {"move", "-mega", "-activate"}:
                    if tag == "-activate" and "Commander" not in fields[1]:
                        continue
                    event["revealed"] = fields[1]
                    if tag == "-mega" and len(fields) > 2:
                        event["stone"] = fields[2]
                if tag == "faint":
                    active.pop(position, None)
            events.append(event)
    return {"leads": public["leads"], "decisionTime": decision, "events": events,
            "revealedSelected": {side: len(names) for side, names in selected.items()}}


def review_bundle(root):
    manifest = json.loads((root / "input-manifest.json").read_text())
    results, hashes, identities, players = [], set(), set(), []
    for row in manifest["files"]:
        if not row["path"].endswith(".html"):
            continue
        file = (root / row["path"]).resolve()
        require(file.is_relative_to(root.resolve()), "replay path outside bundle")
        data = file.read_bytes()
        require(len(data) == row["bytes"] and sha256(data).hexdigest() == row["sha256"], "replay provenance mismatch")
        matches = LOG.findall(data.decode("utf-8"))
        require(len(matches) == 1, "expected exactly one raw battle-log-data block")
        raw = matches[0].strip()
        result = review_protocol(raw)
        protocol_hash = sha256(raw.encode()).hexdigest()
        semantic_id = digest(result)
        require(protocol_hash not in hashes and semantic_id not in identities, "duplicate replay")
        hashes.add(protocol_hash)
        identities.add(semantic_id)
        participants = set(re.findall(r"^\|player\|p[12]\|([^|\n]+)\|", raw, re.M))
        players.append({name.casefold() for name in participants})
        results.append({"htmlSha256": row["sha256"], "protocolSha256": protocol_hash, **result})
    require(bool(results), "no owner replays")
    counts = Counter(event["kind"] for result in results for event in result["events"])
    return {"schema": "pokeprotocol.owner-replay-review.v1", "replays": results,
            "summary": {"games": len(results), "turnStarts": sum(len(row["decisionTime"]) for row in results),
                        "events": dict(counts), "sharedParticipants": len(set.intersection(*players)),
                        "fairFrozenPolicyDecisions": 0,
                        "comparisonBlocker": "Exact own sets, Stat Points and private legal joint requests are unavailable."}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("private_output", type=Path)
    args = parser.parse_args()
    result = review_bundle(args.input)
    file = args.private_output
    with open(file, "x", opener=lambda path, flags: os.open(path, flags, 0o600)) as handle:
        json.dump(result, handle, indent=2)
        handle.write("\n")
    print(json.dumps(result["summary"]))
