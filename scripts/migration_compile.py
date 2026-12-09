"""Execute the pinned calculator compile and describe its reproducible evidence."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import tempfile


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def manifest(root):
    return {str(p.relative_to(root)): digest(p) for p in sorted(root.rglob("*")) if p.is_file()}


def git_revision(path):
    return subprocess.check_output(
        ["git", "-C", str(path), "rev-parse", "HEAD"], text=True
    ).strip()


LAB = Path("champions-lab")
VENDOR = LAB / "vendor"
CALC = VENDOR / "damage-calc"
PROJECT = CALC / "calc"
COMPILER = Path("node_modules/typescript/bin/tsc")
COMMAND = ["node", str(COMPILER), "-p", "."]
COMMAND_TEMPLATE = [*COMMAND, "--outDir", "{output}", "--tsBuildInfoFile", "{output}/build.tsbuildinfo"]


def build_inputs(contract):
    revisions = {
        "lab": git_revision(LAB),
        "showdown": git_revision(VENDOR / "pokemon-showdown"),
        "calc": git_revision(CALC),
    }
    if revisions != contract["engine"]:
        raise ValueError("compile engine revision mismatch")
    return {
        "sourceRevision": git_revision(Path(".")),
        "engine": revisions,
        "nodeVersion": subprocess.check_output(["node", "--version"], text=True).strip(),
        "calculatorSources": manifest(PROJECT / "src"),
        "buildFiles": {
            str(p.relative_to(CALC)): digest(p) for p in (
                CALC / "tsconfig.json", PROJECT / "tsconfig.json",
                PROJECT / "package-lock.json", PROJECT / COMPILER,
                PROJECT / "node_modules/typescript/lib/tsc.js",
            )
        },
    }


def compile_calculator(contract, *, install):
    inputs = build_inputs(contract)
    # All temporary output paths have the same depth as dist, preserving source maps.
    with tempfile.TemporaryDirectory(prefix=".migration-compile-", dir=PROJECT) as directory:
        output = Path(directory)
        command = [arg.format(output=output.name) for arg in COMMAND_TEMPLATE]
        result = subprocess.run(command, cwd=PROJECT, capture_output=True, check=False)
        if result.returncode:
            raise ValueError(
                f"calculator compiler exit {result.returncode}\n"
                + (result.stdout + result.stderr).decode(errors="replace")
            )
        (output / "build.tsbuildinfo").unlink(missing_ok=True)
        outputs = manifest(output)
        if "index.js" not in outputs or "index.d.ts" not in outputs:
            raise ValueError("compiler did not emit the calculator entry points")
        if install:
            shutil.copytree(output, PROJECT / "dist", dirs_exist_ok=True)
    return {
        **inputs,
        "cwd": str(PROJECT),
        "command": COMMAND_TEMPLATE,
        "exitStatus": result.returncode,
        "stdoutSha256": hashlib.sha256(result.stdout).hexdigest(),
        "stderrSha256": hashlib.sha256(result.stderr).hexdigest(),
        "outputs": outputs,
    }


def verify_installed(outputs):
    return all((PROJECT / "dist" / path).is_file() and
               digest(PROJECT / "dist" / path) == checksum
               for path, checksum in outputs.items())
