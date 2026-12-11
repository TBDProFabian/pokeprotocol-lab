"""Advance a sealed M-D campaign with the pinned serial evaluator."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import tempfile

ROOT = Path(__file__).resolve().parents[3]
HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle", type=Path)
    parser.add_argument("--sha256", required=True)
    parser.add_argument("--engine", type=Path, default=ROOT / "champions-lab")
    parser.add_argument("--certificate", type=Path, default=ROOT / "reports/md/migration-certification.json")
    parser.add_argument("--steps", type=int, choices=range(1, 5), default=1)
    parser.add_argument("--status", action="store_true")
    parser.add_argument("--report", type=Path)
    parser.add_argument("--time-limit", type=int, default=720, help="total evaluator budget in seconds")
    args = parser.parse_args()
    if not 1 <= args.time_limit <= 3600:
        parser.error("time limit must be between 1 and 3600 seconds")
    bundle, engine = args.bundle.resolve(), args.engine.resolve()
    manifest = bundle / "SHA256.json"
    digest = args.sha256
    seal = [sys.executable, HERE / "checkpoint_bundle.py"]
    subprocess.run([*seal, "verify", bundle, "--sha256", digest], check=True)
    if args.status:
        records = sorted((bundle / "journal").glob("step-*.json"))
        head = json.loads(records[-1].read_bytes()) if records else None
        print(json.dumps({"manifest_sha256": digest, "head": head and head["id"],
                          "phase": head["payload"]["phase"] if head else "unstarted"}))
        return
    for file in ("core.mjs", "campaign.mjs", "run-campaign.ts"):
        shutil.copyfile(HERE / file, engine / "scripts" / file)
    shutil.copyfile(ROOT / "research/shared/discovery_usage_gate.ts", engine / "scripts/discovery_usage_gate.ts")
    usage = bundle / "usage.json"
    command = ["node", "scripts/run-campaign.ts", bundle / "config.json", bundle / "field.json",
               usage if usage.exists() else "-", args.certificate.resolve()]
    deadline = time.monotonic() + args.time_limit
    for _ in range(args.steps):
        # The last sealed checkpoint remains usable if the evaluator fails or is interrupted.
        with tempfile.TemporaryDirectory(prefix=".campaign-", dir=bundle.parent) as temp:
            work = Path(temp) / "step"
            shutil.copytree(bundle, work)
            (work / "SHA256.json").unlink()
            result = subprocess.run([*command, work / "journal"], cwd=engine, check=True, text=True,
                                    stdout=subprocess.PIPE, timeout=max(0.01, deadline - time.monotonic()))
            head = json.loads(result.stdout.strip().splitlines()[-1])
            # A versioned sibling avoids replacing an input checkpoint or exposing a partial artifact.
            digest = subprocess.check_output([*seal, "seal", work], text=True).strip()
            successor = bundle.parent / ("checkpoint-" + digest)
            if not successor.exists():
                os.rename(work, successor)
            subprocess.run([*seal, "verify", successor, "--sha256", digest], check=True)
        bundle = successor
        status = {**head, "manifest_sha256": digest, "directory": str(bundle)}
        print(json.dumps(status), flush=True)
        if args.report:
            report = args.report.resolve()
            report.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=report.parent, delete=False) as handle:
                pending = Path(handle.name)
                handle.write((json.dumps(status, indent=2) + "\n").encode())
            os.replace(pending, report)
        if head["phase"] == "review" and args.report:
            shutil.copyfile(HERE / "export-review.ts", engine / "scripts/export-review.ts")
            with tempfile.TemporaryDirectory(dir=report.parent) as temporary:
                subprocess.run(["node", "scripts/export-review.ts", bundle / "journal" /
                                f'step-{head["sequence"]:06}.json', temporary], cwd=engine, check=True)
                for file in Path(temporary).iterdir():
                    os.replace(file, report.with_suffix("." + file.name))
        if head["phase"] in ("review", "decided"):
            break


if __name__ == "__main__":
    main()
