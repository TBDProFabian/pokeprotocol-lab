"""Run after obtaining the addendum certificate in a disposable checkout."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

GATE = [sys.executable, "-B", "scripts/migration_gate.py"]
CONTRACT = "data/md/migration-contract.json"


def reject(out, expected, action="promote", *args):
    result = subprocess.run([*GATE, action, CONTRACT, str(out), *args], capture_output=True, text=True)
    assert result.returncode != 0 and expected in result.stderr, (expected, result.stderr)
    assert not (out/"migration-certification.json").exists()
    print(result.stderr.strip())


with tempfile.TemporaryDirectory() as directory:
    out = Path(directory)/"md"
    shutil.copytree("reports/md", out)
    (out/"migration-certification.json").unlink()
    reject(out, "use verify or compile or run", "receipt", "regression")
    for name, expected, change in (
        ("regression.json", "case IDs", lambda d: d["cases"][0].update(id="invented")),
        ("native-smoke.json", "native smoke failed", lambda d: d.update(invalid=99)),
        ("native-actions.json", "invalid native choice telemetry", lambda d: d.update(rejected=1)),
        ("oracle-b.json", "repeated oracle seeds", lambda d: d.update(seed="md-oracle-a")),
        ("policy-actions.json", "invalid native choice telemetry", lambda d: d.update(rejected=1)),
        ("changes.json", "result hashes changed", lambda d: d.update(unreviewed=True)),
    ):
        file = out/name
        original = file.read_bytes()
        data = json.loads(original)
        change(data)
        file.write_text(json.dumps(data))
        reject(out, expected)
        file.write_bytes(original)
