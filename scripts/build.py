"""Create a Pages artifact with a strict allow-list of public files."""
import json
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "dist"
catalog = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
if not catalog.get("services"):
    raise SystemExit("Refusing to build without pricing data.")
if DESTINATION.exists():
    shutil.rmtree(DESTINATION)
DESTINATION.mkdir()
for name in ("index.html", "estimate.html", "config.html", "404.html", ".nojekyll"):
    shutil.copy2(ROOT / name, DESTINATION / name)
for name in ("assets", "data"):
    shutil.copytree(ROOT / name, DESTINATION / name)
subprocess.run(["node",str(ROOT / "scripts" / "build_tokens.js"),str(DESTINATION / "assets" / "design-tokens.css")],check=True)
print(f"Built site with {len(catalog['services'])} pricing rows in dist/.")
