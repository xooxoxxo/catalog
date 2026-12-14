"""Run a packaged Mac build without accessing an inventory, any provider or credentials."""
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile
import time

app=Path(sys.argv[1]).resolve()
binary=app/"Contents/MacOS/catalog"
arch=sys.argv[2] if len(sys.argv)>2 else platform.machine()
if arch not in ("arm64","x86_64"):
    raise SystemExit("Unsupported macOS architecture")
with tempfile.TemporaryDirectory() as home:
    os_name="aarch64" if arch=="arm64" else arch
    start=time.monotonic()
    result=subprocess.run(["/usr/bin/arch","-"+arch,str(binary),"--smoke-test"],
        env={**os.environ,"HOME":home,"XDG_CONFIG_HOME":home,"CFFIXED_USER_HOME":home},
        timeout=30,capture_output=True,text=True)
    if result.returncode or ("CATALOG_SMOKE_READY "+os_name) not in result.stdout:
        raise SystemExit("Startup failed. "+result.stderr[-1000:])
    print("WebView and native startup passed on",arch,round(1000*(time.monotonic()-start)),"ms")
