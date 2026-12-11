"""Resume public, authorized Limitless collection on a machine with normal access."""
import argparse
from datetime import date, datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import tempfile
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from limitless_archive import EVENT_ID, archive_to_snapshot

HOST = "https://play.limitlesstcg.com"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def fetch(url):
    with build_opener(NoRedirect()).open(Request(url, headers={
        "User-Agent": "Poképrotocol public M-D tournament snapshot"
    }), timeout=15) as response:
        return response.read(10_000_001)


def install(path, body):
    path.parent.mkdir(parents=True, exist_ok=True)
    # Close the handle before publication so Windows does not deny sharing.
    with tempfile.TemporaryDirectory(dir=path.parent) as scratch:
        temporary = Path(scratch) / "content"
        with temporary.open("xb") as out:
            out.write(body)
            out.flush()
            os.fsync(out.fileno())
        os.link(temporary, path)


def receipts_for(root):
    receipts = {}
    ledger = root / "requests.jsonl"
    if ledger.exists():
        for line in ledger.read_text(encoding="utf-8").splitlines():
            record = json.loads(line)
            if record["status"] == "downloaded":
                previous = receipts.get(record["path"])
                if previous and any(previous[key] != record[key] for key in ("url", "sha256")):
                    raise ValueError("Conflicting collection receipts")
                receipts[record["path"]] = record
    return receipts


def read_listing(read, as_of, max_pages=40):
    events = []
    prior_day = "9999-12-31"
    listing_ids = set()
    for page in range(1, max_pages + 1):
        params = urlencode({"game": "VGC", "limit": 100, "page": page})
        rows = json.loads(read(f"pages/{page}.json", "/api/tournaments?" + params))
        if not isinstance(rows, list):
            raise ValueError("listing did not return rows")
        if len(rows) > 100:
            raise ValueError("listing exceeded requested page size")
        for row in rows:
            ident = row["id"]
            if not isinstance(ident, str) or not EVENT_ID.fullmatch(ident) or ident in listing_ids:
                raise ValueError("invalid or duplicated listing ID")
            listing_ids.add(ident)
            day = row["date"][:10]
            if date.fromisoformat(day).isoformat() != day or day > prior_day:
                raise ValueError("unordered or malformed event listing")
            prior_day = day
            if "2026-12-02" <= day < as_of:
                events.append(row)
        if len(rows) < 100 or prior_day < "2026-12-02":
            break
    else:
        raise ValueError("listing limit reached before regulation boundary")
    return events


def verify_partial(root, *, rebuild=False):
    root = root.resolve()
    receipts = receipts_for(root)
    index = root / "events.json"
    settings = json.loads((root / "collection.json").read_bytes())
    as_of = settings["asOf"]
    pending = []
    for relative, receipt in receipts.items():
        path = root / relative
        path.resolve().relative_to(root)
        if not path.exists():
            pending.append(relative)
        elif (not receipt["url"].startswith(HOST + "/") or
              hashlib.sha256(path.read_bytes()).hexdigest() != receipt["sha256"]):
            raise ValueError(f"Modified or unattributed cache: {relative}")
    if not index.exists():
        raise ValueError("Listing incomplete: an event index has not yet been frozen")
    def verified_page(relative, route):
        prior = receipts.get(relative)
        if not prior or relative in pending or prior["url"] != HOST + route:
            raise ValueError(f"Missing or unattributed listing page: {relative}")
        return (root / relative).read_bytes()

    from_listing = read_listing(verified_page, as_of)
    if from_listing != json.loads(index.read_bytes()):
        raise ValueError("Event index differs from verified pages")
    missing = []
    for event in from_listing:
        ident = event["id"]
        for filename, route in (("details.html", f"/tournament/{ident}/details"),
                                ("standings.json", f"/api/tournaments/{ident}/standings")):
            relative = f"{ident}/{filename}"
            if (root / relative).exists():
                if relative not in receipts or receipts[relative]["url"] != HOST + route:
                    raise ValueError(f"Unsealed source file: {relative}")
            elif event.get("finished") is not False:
                missing.append(relative)
    payload = archive_to_snapshot(root, HOST + "/api", as_of)
    published = root / "normalized.json"
    complete = not missing and not pending and published.exists()
    if complete and not rebuild and json.loads(published.read_bytes()) != payload:
        raise ValueError("Published snapshot differs from reconstructed sources")
    payload["archiveEvidence"].update({"collectorReceipts": receipts, "unpublishedReceipts": pending,
                                      "missingSourceFiles": missing, "collectionComplete": complete})
    return payload


def collect(root, as_of, download=fetch, max_pages=40):
    root.mkdir(parents=True, exist_ok=True)
    state = root / "collection.json"
    params = {"source": HOST + "/api", "asOf": as_of}
    if not state.exists():
        install(state, json.dumps(params).encode())
    if json.loads(state.read_bytes()) != params:
        raise ValueError("Resume requires the same source and exclusive date")
    ledger = root / "requests.jsonl"
    receipts = receipts_for(root)

    def record(row):
        with ledger.open("a", encoding="utf-8") as out:
            out.write(json.dumps({"at": datetime.now(timezone.utc).isoformat(), **row}) + "\n")
            out.flush()
            os.fsync(out.fileno())

    def read(relative, route):
        path = root / relative
        url = HOST + route
        if path.exists():
            data = path.read_bytes()
            prior = receipts.get(relative)
            if not prior or prior["url"] != url or prior["sha256"] != hashlib.sha256(data).hexdigest():
                raise ValueError(f"Unsealed or modified cache: {relative}")
            return data
        try:
            data = download(url)
        except (HTTPError, OSError) as error:
            record({"path": relative, "url": url, "status": "stopped", "httpStatus": getattr(error, "code", None)})
            raise
        if not data or len(data) > 10_000_000:
            raise ValueError(f"Invalid source response size: {relative}")
        prior = receipts.get(relative)
        if prior and (prior["url"] != url or prior["sha256"] != hashlib.sha256(data).hexdigest()):
            raise ValueError(f"Source changed since pending receipt: {relative}")
        record({"path": relative, "url": url, "status": "downloaded",
                "sha256": hashlib.sha256(data).hexdigest()})
        install(path, data)
        return data

    events = read_listing(read, as_of, max_pages)
    raw_events = json.dumps(events, sort_keys=True).encode()
    index = root / "events.json"
    if index.exists():
        if index.read_bytes() != raw_events:
            raise ValueError("event index differs from frozen listing")
    else:
        install(index, raw_events)
    for event in events:
        ident = event["id"]
        if event.get("finished") is False:
            continue
        read(f"{ident}/details.html", f"/tournament/{ident}/details")
        read(f"{ident}/standings.json", f"/api/tournaments/{ident}/standings")
    return archive_to_snapshot(root, HOST + "/api", as_of)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--as-of", help="exclusive ISO date")
    parser.add_argument("--rebuild", action="store_true", help="reclassify verified raw bytes without comparing an older derived snapshot")
    parser.add_argument("--verify-partial", type=Path, metavar="OUTPUT")
    args = parser.parse_args()
    if args.verify_partial:
        payload = verify_partial(args.directory, rebuild=args.rebuild)
        install(args.verify_partial, (json.dumps(payload, indent=2) + "\n").encode())
        return
    if args.rebuild:
        parser.error("--rebuild requires --verify-partial")
    if not args.as_of or date.fromisoformat(args.as_of).isoformat() != args.as_of or args.as_of <= "2026-12-02":
        parser.error("choose an exclusive ISO date after M-D launch")
    try:
        payload = collect(args.directory, args.as_of)
    except (HTTPError, OSError, ValueError) as error:
        parser.exit(1, f"Collection stopped without publishing: {error}\n")
    output = args.directory / "normalized.json"
    body = (json.dumps(payload, indent=2) + "\n").encode()
    if output.exists():
        if output.read_bytes() != body:
            parser.exit(1, "Existing normalized snapshot differs\n")
    else:
        install(output, body)


if __name__ == "__main__":
    main()
