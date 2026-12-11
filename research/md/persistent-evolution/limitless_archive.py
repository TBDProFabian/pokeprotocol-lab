"""Convert a downloaded M-D Limitless snapshot to the tournament input schema.

The snapshot workflow saves events.json, then <event-id>/details.html and
standings.json per event. No network calls or stat-point inference occur here.
"""
import argparse
from datetime import date
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata


FORMAT = "gen9championsvgc2026regmd"
MD_START = "2026-12-02"
EVENT_ID = re.compile(r"[A-Za-z0-9_-]{1,80}")
MD = re.compile(r"\b(?:m[-–/]d|regmd|(?:reg(?:ulation)?\s*(?:set\s*)?)md)\b", re.I)
OTHER = re.compile(r"\b(?:m[-–/][a-ce-z]|regm[a-ce-z]|reg(?:ulation)?\s+[i-j]|singles?\s+(?:battles?|format|ladder)|(?:battle format|format)\s*:\s*singles\b)\b", re.I)
CUSTOM = re.compile(r"\b(?:custom rules?|draft league|monotype|random battles?)\b", re.I)
SET_FIELDS = ("species", "name", "id", "item", "ability", "nature", "attacks",
              "moves", "gender", "level", "statPoints")


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.suppressed = 0
        self.chunks = []

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "template"):
            self.suppressed += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style", "template") and self.suppressed:
            self.suppressed -= 1

    def handle_data(self, data):
        if not self.suppressed:
            self.chunks.append(data)


def content(path, hashes, root):
    path.resolve().relative_to(root)
    raw = path.read_bytes()
    hashes[path.relative_to(root).as_posix()] = hashlib.sha256(raw).hexdigest()
    return raw.decode("utf-8")


def rejected_rules(text):
    restricted = re.sub(r"\b(?:no|without) custom rules?\b", "", text, flags=re.I)
    return OTHER.search(text) or CUSTOM.search(restricted) or re.search(
        r"(?i)\b(?:bans|banlist|banned(?: pok[eé]mon)?|restricted pok[eé]mon)\s*:\s*(?!none\b)\S", text
    )


def archive_to_snapshot(root, source, as_of):
    root = root.resolve()
    if not source.strip() or date.fromisoformat(as_of).isoformat() != as_of or as_of <= MD_START:
        raise ValueError("use an attributable source and an exclusive ISO date after M-D launch")
    hashes = {}
    rows = json.loads(content(root / "events.json", hashes, root))
    if not isinstance(rows, list):
        raise ValueError("events.json must contain an array")
    events, excluded, seen = [], [], set()
    for row in rows:
        ident = row["id"]
        if not isinstance(ident, str) or not EVENT_ID.fullmatch(ident) or ident in seen:
            raise ValueError(f"invalid or duplicate event identifier: {ident!r}")
        seen.add(ident)
        name = unicodedata.normalize("NFKC", row["name"])
        day = row["date"][:10]
        if date.fromisoformat(day).isoformat() != day:
            raise ValueError(f"invalid event date: {ident}")
        vegas = "2026-12-04" <= day <= "2026-12-06" and re.search(
            r"\blas vegas\b", name, re.I
        ) and re.search(r"\bregionals?\b", name, re.I)
        if vegas:
            excluded.append({"id": ident, "reason": "2027 Las Vegas Regional was M-C"})
            continue
        if not MD_START <= day < as_of or OTHER.search(name) or row.get("finished") is False:
            excluded.append({"id": ident, "reason": "out of scope or unfinished"})
            continue
        try:
            details = content(root / ident / "details.html", hashes, root)
            standings = json.loads(content(root / ident / "standings.json", hashes, root))
        except (FileNotFoundError, UnicodeDecodeError, json.JSONDecodeError):
            excluded.append({"id": ident, "reason": "missing or invalid archived details or standings"})
            continue
        page = VisibleText()
        page.feed(details)
        text = unicodedata.normalize("NFKC", " ".join(page.chunks))
        if not MD.search(text):
            excluded.append({"id": ident, "reason": "no affirmative M-D rules"})
            continue
        if rejected_rules(text) or rejected_rules(name) or row.get("customRules") or OTHER.search(str(row.get("format", ""))):
            excluded.append({"id": ident, "reason": "conflicting regulation or custom battle rules"})
            continue
        if not isinstance(standings, list):
            excluded.append({"id": ident, "reason": "standings is not an array"})
            continue
        entrants = []
        for entry in standings:
            roster = entry.get("decklist")
            sanitized = [{key: pokemon[key] for key in SET_FIELDS if key in pokemon}
                         for pokemon in roster] if isinstance(roster, list) and all(
                isinstance(pokemon, dict) for pokemon in roster
            ) else []
            entrants.append({"placing": entry.get("placing"), "decklist": sanitized})
        event = {"id": ident, "name": name, "date": row["date"], "players": row["players"],
                 "format": FORMAT}
        for key in ("finished", "status"):
            if key in row:
                event[key] = row[key]
        cutoff = (event["players"] + 1) // 2
        top = [row for row in entrants if type(row["placing"]) is int and 1 <= row["placing"] <= cutoff]
        published = {row["placing"] for row in top}
        events.append({"event": event, "standings": entrants, "intakeEvidence": {
            "regulationEvidence": f"{ident}/details.html",
            "sourceFinished": event.get("finished", event.get("status")),
            "topHalfCutoff": cutoff,
            "missingPlacements": sorted(set(range(1, cutoff + 1)) - published),
            "topHalfRowsWithoutSixSlots": sum(len(row["decklist"]) != 6 for row in top),
        }})
    return {"source": source, "asOf": as_of, "events": events,
            "archiveEvidence": {"files": hashes, "excludedEvents": excluded}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", required=True)
    parser.add_argument("--as-of", required=True)
    args = parser.parse_args()
    payload = archive_to_snapshot(args.archive, args.source, args.as_of)
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(payload, file, indent=2)
        file.write("\n")


if __name__ == "__main__":
    main()
