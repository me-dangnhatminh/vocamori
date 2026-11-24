"""Validate and package the WXT Chrome MV3 build for the product download."""

import json
import os
import re
import argparse
from pathlib import Path
from urllib.parse import urlparse
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
source = root / ".output" / "chrome-mv3"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--dev", action="store_true", help="allow a local API and write a development-only archive")
args = parser.parse_args()
destination = (root / ".output" / "lingora-extension-dev.zip" if args.dev
               else root.parent / "web" / "public" / "lingora-extension.zip")
origin = (os.environ.get("EXTENSION_API_ORIGIN") or
          (f"https://{os.environ['VERCEL_URL']}" if os.environ.get("VERCEL_URL") else "http://localhost:3000")).rstrip("/")
parsed = urlparse(origin)
if (parsed.scheme not in {"https", "http"} or not parsed.netloc or parsed.path or parsed.query
        or parsed.fragment or parsed.username or parsed.password):
    raise SystemExit("EXTENSION_API_ORIGIN must be an origin, such as https://example.com")
if parsed.scheme != "https" and parsed.netloc != "localhost:3000":
    raise SystemExit("EXTENSION_API_ORIGIN must use HTTPS outside localhost:3000")
if os.environ.get("VERCEL") in {"1", "true"} and parsed.netloc == "localhost:3000":
    raise SystemExit("Vercel builds require EXTENSION_API_ORIGIN or VERCEL_URL; refusing to package a localhost API")
if parsed.scheme != "https" and not args.dev:
    raise SystemExit("Release packaging requires an HTTPS EXTENSION_API_ORIGIN; use --dev for a local archive")

manifest_path = source / "manifest.json"
if not manifest_path.is_file():
    raise SystemExit("Missing extension build; run pnpm build:ext first")
manifest = json.loads(manifest_path.read_text())
if manifest.get("manifest_version") != 3 or manifest.get("background", {}).get("service_worker") != "background.js":
    raise SystemExit("Expected the Lingora Manifest V3 service worker")
if manifest.get("permissions") != ["storage", "tabs", "sidePanel"]:
    raise SystemExit("Extension permissions changed unexpectedly")
if manifest.get("action", {}).get("default_popup") != "popup.html" or manifest.get("side_panel", {}).get("default_path") != "vocabulary.html":
    raise SystemExit("Extension UI paths changed unexpectedly")
expected_host_permissions = ["http://*/*", "https://*/*", f"{origin}/*"]
if manifest.get("host_permissions") != expected_host_permissions:
    raise SystemExit("WXT build API origin differs from packaging origin; rebuild the extension")

required = {
    "manifest.json", "background.js", "popup.html", "vocabulary.html",
    "lingora-app-icon.png", "lingora-logo-horizontal.svg",
}
for script in manifest.get("content_scripts", []):
    required.update(script.get("js", []))
    required.update(script.get("css", []))
for page in ("popup.html", "vocabulary.html"):
    html = (source / page).read_text()
    required.update(value.lstrip("/") for value in re.findall(r'(?:src|href)="([^"]+)"', html)
                    if not value.startswith(("https:", "http:", "data:", "#")))
for name in required:
    if name.startswith("/") or ".." in Path(name).parts or not (source / name).is_file():
        raise SystemExit(f"Missing or unsafe extension runtime asset: {name}")

files = {path.relative_to(source).as_posix(): path.read_bytes()
         for path in source.rglob("*") if path.is_file()}
if not required.issubset(files):
    raise SystemExit("WXT output is incomplete")
if any(name.endswith((".map", ".ts", ".tsx")) or name.startswith(("src/", ".wxt/", "node_modules/"))
       or "/.env" in f"/{name}" for name in files):
    raise SystemExit("Refusing to package source or environment files")
if origin.encode() not in files["background.js"]:
    raise SystemExit("Background API origin differs from packaging origin; rebuild the extension")
credential_marker = re.compile(
    rb"SUPABASE_(?:SERVICE_ROLE_KEY|SECRET_KEY)|(?:OPENAI|ANTHROPIC)_API_KEY|"
    rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:process|import\.meta)\.env"
)
sensitive_values = [value.encode() for name, value in os.environ.items()
                    if re.search(r"(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY|SERVICE_ROLE)", name, re.I)
                    and len(value) >= 16]
for name, data in files.items():
    if credential_marker.search(data) or any(value in data for value in sensitive_values):
        raise SystemExit(f"Refusing to package possible credentials in {name}")

destination.parent.mkdir(exist_ok=True)
with ZipFile(destination, "w", ZIP_DEFLATED) as archive:
    for name, data in sorted(files.items()):
        archive.writestr(name, data)
print(destination)
