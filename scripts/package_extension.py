"""Build docs/app live web demo bundle, validate store-ready zip, and write SHA-256."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
APP_DIR = ROOT / "docs" / "app"
DIST_ZIP = ROOT / "docs" / "taskpulse-extension.zip"
SHA_FILE = ROOT / "docs" / "taskpulse-extension.zip.sha256"

EXTENSION_FILES = [
    "manifest.json",
    "background.js",
    "popup.html",
    "popup.css",
    "popup.js",
    "src/core/task_logic.js",
    "icons/icon16.png",
    "icons/icon48.png",
    "icons/icon128.png",
]


def validate_versions() -> str:
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    assert manifest["manifest_version"] == 3, "manifest_version must be 3"
    assert manifest["version"] == pkg["version"], (
        f"Version mismatch: manifest={manifest['version']} vs package={pkg['version']}"
    )
    return str(manifest["version"])


def main() -> None:
    version = validate_versions()

    # 1. Sync popup assets into docs/app/ for live GitHub Pages preview
    if APP_DIR.exists():
        shutil.rmtree(APP_DIR)
    APP_DIR.mkdir(parents=True, exist_ok=True)
    for rel in ("popup.html", "popup.css", "popup.js", "src/core/task_logic.js", "icons/icon128.png"):
        src = ROOT / rel
        dst = APP_DIR / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)

    css_path = APP_DIR / "popup.css"
    css = css_path.read_text(encoding="utf-8")
    css = css.replace("width: 400px;", "width: 100%; max-width: 420px; margin: 0 auto;")
    css = css.replace("max-height: 600px;", "max-height: none;")
    css_path.write_text(css, encoding="utf-8", newline="\n")

    # 2. Build Chrome Web Store-ready zip (no dev/test/doc files inside)
    with zipfile.ZipFile(DIST_ZIP, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in EXTENSION_FILES:
            p = ROOT / rel
            assert p.exists(), f"Missing extension file: {rel}"
            zf.write(p, arcname=rel)

    # 3. Audit archive contents
    with zipfile.ZipFile(DIST_ZIP, "r") as zf:
        names = set(zf.namelist())
        assert names == set(EXTENSION_FILES), f"Unexpected zip contents: {names}"
        for forbidden in ("tests/", "scripts/", "docs/", ".git/", "node_modules/"):
            assert not any(n.startswith(forbidden) for n in names), f"Forbidden entry: {forbidden}"

    # 4. Write deterministic SHA-256 checksum
    digest = hashlib.sha256(DIST_ZIP.read_bytes()).hexdigest()
    SHA_FILE.write_text(f"{digest}  taskpulse-extension.zip\n", encoding="utf-8", newline="\n")
    print(f"Packaged TaskPulse v{version}: {DIST_ZIP.stat().st_size} bytes | sha256={digest[:16]}...")


if __name__ == "__main__":
    main()
