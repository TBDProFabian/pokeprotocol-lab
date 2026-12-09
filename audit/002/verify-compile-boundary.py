"""Exercise the repaired compile gate offline with an already validated M-D engine.

Run from a disposable full checkout with champions-lab/ and reports/md prepared by
the offline workflow. The probe uses a temporary copy of the reports and performs
real recompilations. It leaves the source reports and installed calculator intact.
"""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

GATE = [sys.executable, "-B", "scripts/migration_gate.py"]
CONTRACT = "data/md/migration-contract.json"


def run(action, out, *args, expected=None):
    result = subprocess.run(
        [*GATE, action, CONTRACT, str(out), *args], capture_output=True, text=True
    )
    if expected is None:
        assert result.returncode == 0, result.stdout + result.stderr
    else:
        assert result.returncode != 0 and expected in result.stderr, result
        print(result.stderr.strip())


with tempfile.TemporaryDirectory() as directory:
    out = Path(directory) / "md"
    shutil.copytree("reports/md", out)
    compile_path = out / "gate-compile.json"
    compile_receipt = json.loads(compile_path.read_text())
    run("receipt", out, "compile", expected="use verify or compile")

    forged = {**compile_receipt, "evidence": {"exitStatus": 0}}
    compile_path.write_text(json.dumps(forged))
    run("promote", out, expected="compile evidence mismatch")
    assert not (out / "migration-certification.json").exists()

    compile_path.write_text(json.dumps(compile_receipt))
    run("promote", out)
    print("Reproduced compiler output and promoted authentic evidence")

    run("verify", out)
    run("promote", out, expected="not certified: compile")
    assert not (out / "migration-certification.json").exists()
