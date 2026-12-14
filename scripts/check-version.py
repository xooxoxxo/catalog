"""Reject inconsistent version tags before signing."""
import json
from pathlib import Path
import sys
import tomllib

npm_lock=json.loads(Path("package-lock.json").read_text())
crates=tomllib.loads(Path("src-tauri/Cargo.lock").read_text())["package"]
versions = {
    json.loads(Path("package.json").read_text())["version"],
    npm_lock["version"],
    npm_lock["packages"][""]["version"],
    next(c["version"] for c in crates if c["name"]=="catalog" and "source" not in c),
    json.loads(Path("src-tauri/tauri.conf.json").read_text())["version"],
    tomllib.loads(Path("src-tauri/Cargo.toml").read_text())["package"]["version"]
}
if len(versions) != 1 or (len(sys.argv)>1 and sys.argv[1] != "v"+next(iter(versions))):
    raise SystemExit("Tag and app versions must match")
print(versions.pop())
