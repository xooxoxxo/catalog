"""Reject inconsistent version tags before signing."""
import json
from pathlib import Path
import sys
import tomllib

versions = {
    json.loads(Path("package.json").read_text())["version"],
    json.loads(Path("package-lock.json").read_text())["version"],
    json.loads(Path("src-tauri/tauri.conf.json").read_text())["version"],
    tomllib.loads(Path("src-tauri/Cargo.toml").read_text())["package"]["version"]
}
if len(versions) != 1 or (len(sys.argv)>1 and sys.argv[1] != "v"+next(iter(versions))):
    raise SystemExit("Tag and app versions must match")
print(versions.pop())
