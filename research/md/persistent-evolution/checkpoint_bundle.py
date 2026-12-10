"""Seal or verify an explicitly supplied persistent campaign checkpoint artifact."""
import argparse
from hashlib import file_digest
import json
from pathlib import Path


def inventory(root):
    files = {}
    required = {"config.json", "field.json"}
    for file in sorted(root.rglob("*")):
        relative = file.relative_to(root).as_posix()
        if file.is_symlink():
            raise ValueError(f"Symlink in checkpoint: {relative}")
        if not file.is_file() or relative == "SHA256.json":
            continue
        if relative not in required | {"usage.json"} and not relative.startswith("journal/"):
            raise ValueError(f"Unexpected campaign input: {relative}")
        with file.open("rb") as handle:
            files[relative] = file_digest(handle, "sha256").hexdigest()
    if not required <= files.keys():
        raise ValueError("Checkpoint requires config.json and field.json")
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("seal", "verify"))
    parser.add_argument("root", type=Path)
    parser.add_argument("--sha256")
    args = parser.parse_args()
    manifest = args.root / "SHA256.json"
    files = inventory(args.root)
    if args.mode == "seal":
        with manifest.open("x") as file:
            json.dump(files, file, indent=2)
            file.write("\n")
    else:
        with manifest.open("rb") as handle:
            if file_digest(handle, "sha256").hexdigest() != args.sha256:
                raise ValueError("Checkpoint manifest hash mismatch")
        if json.loads(manifest.read_text()) != files:
            raise ValueError("Checkpoint payload differs from its manifest")
    with manifest.open("rb") as handle:
        print(file_digest(handle, "sha256").hexdigest())


if __name__ == "__main__":
    main()
