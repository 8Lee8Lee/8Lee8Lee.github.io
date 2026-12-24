"""Create a Pages artifact with a strict allow-list of public files."""
import json
import hashlib
from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = ROOT / "dist"
catalog = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
if catalog.get("version") != 2 or not catalog.get("services") or not catalog.get("tiers"):
    raise SystemExit("Refusing to build without pricing data.")
if DESTINATION.exists():
    shutil.rmtree(DESTINATION)
DESTINATION.mkdir()
for name in ("index.html", "estimate.html", "custom-quote.html", "contact.html", "config.html", "404.html", ".nojekyll"):
    shutil.copy2(ROOT / name, DESTINATION / name)
for name in ("assets", "data"):
    shutil.copytree(ROOT / name, DESTINATION / name)
subprocess.run(["node",str(ROOT / "scripts" / "build_tokens.js"),str(DESTINATION / "assets" / "design-tokens.css")],check=True)
asset_files=sorted(path for path in (DESTINATION / "assets").rglob("*") if path.is_file())
digest=hashlib.sha256()
for path in asset_files:
    digest.update(str(path.relative_to(DESTINATION)).encode())
    digest.update(path.read_bytes())
version=digest.hexdigest()[:12]
# Keep module imports and entry assets on the same cache version.
for path in (DESTINATION / "assets").glob("*.js"):
    content=path.read_text(encoding="utf-8")
    content=re.sub(r"(\bfrom\s*['\"])(\./[^'\"?]+\.js)(['\"])",lambda match:match[1]+match[2]+"?v="+version+match[3],content)
    path.write_text(content,encoding="utf-8")
for path in DESTINATION.glob("*.html"):
    content=path.read_text(encoding="utf-8")
    content=re.sub(r"(\b(?:src|href)=['\"])(assets/[^'\"?]+\.(?:css|js|svg))(['\"])",lambda match:match[1]+match[2]+"?v="+version+match[3],content)
    path.write_text(content,encoding="utf-8")
print(f"Built site with {len(catalog['services'])} pricing rows in dist/.")
