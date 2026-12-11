"""Advance one sealed campaign to its configured frozen boundary."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
OPERATORS = ROOT / "research/md/persistent-evolution"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("--budget", type=int, default=600)
    parser.add_argument("--max-steps", type=int, default=11)
    args = parser.parse_args()
    if not 1 <= args.max_steps <= 11:
        parser.error("max-steps must be between 1 and 11")
    bundle = args.bundle.resolve()
    report = bundle.with_name(bundle.name + "-status.json")
    costs = bundle.with_name(bundle.name + "-timing.jsonl")
    checkpoint = [sys.executable, OPERATORS / "checkpoint_bundle.py"]
    if report.exists():
        status = json.loads(report.read_bytes())
        current = Path(status["directory"])
        digest = status["manifest_sha256"]
        if current.parent != bundle.parent or current.name != "checkpoint-" + digest:
            raise ValueError("Checkpoint pointer is outside the campaign directory")
    else:
        current = bundle
        status = {}
        if (bundle / "SHA256.json").exists():
            from hashlib import sha256
            digest = sha256((bundle / "SHA256.json").read_bytes()).hexdigest()
        else:
            digest = subprocess.check_output([*checkpoint, "seal", bundle], text=True).strip()
    subprocess.run([*checkpoint, "verify", current, "--sha256", digest], check=True)
    if (current / "config.json").read_bytes() != (bundle / "config.json").read_bytes():
        raise ValueError("Checkpoint belongs to a different campaign")
    deadline = time.monotonic() + args.budget
    for _ in range(args.max_steps):
        if status.get("phase") in ("frozen", "review", "decided"):
            return
        started = time.monotonic()
        remaining = int(deadline - started)
        if remaining < 2:
            return
        subprocess.run([sys.executable, OPERATORS / "operate.py", current, "--sha256", digest,
                        "--time-limit", str(min(remaining, 600)), "--report", report], check=True)
        status = json.loads(report.read_bytes())
        current = Path(status["directory"])
        digest = status["manifest_sha256"]
        with costs.open("a", encoding="utf-8") as out:
            out.write(json.dumps({**status, "wallSeconds": round(time.monotonic() - started, 3)}) + "\n")


if __name__ == "__main__":
    main()
