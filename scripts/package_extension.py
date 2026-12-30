"""Build docs/app live web demo bundle and dist/taskpulse-extension.zip."""

from __future__ import annotations

from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
APP_DIR = ROOT / "docs" / "app"
DIST_ZIP = ROOT / "docs" / "taskpulse-extension.zip"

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


def main() -> None:
    # 1. Sync popup assets into docs/app/ for the live GitHub Pages interactive preview
    if APP_DIR.exists():
        shutil.rmtree(APP_DIR)
    APP_DIR.mkdir(parents=True, exist_ok=True)
    for rel in ("popup.html", "popup.css", "popup.js", "src/core/task_logic.js", "icons/icon128.png"):
        src = ROOT / rel
        dst = APP_DIR / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)

    # Slight fluid width override inside docs/app/popup.css when embedded in iframe
    css_path = APP_DIR / "popup.css"
    css = css_path.read_text(encoding="utf-8")
    css = css.replace("width: 400px;", "width: 100%; max-width: 420px; margin: 0 auto;")
    css = css.replace("max-height: 600px;", "max-height: none;")
    css_path.write_text(css, encoding="utf-8", newline="\n")

    # 2. Build downloadable unpacked Chrome Extension zip directly inside docs/
    with zipfile.ZipFile(DIST_ZIP, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in EXTENSION_FILES:
            zf.write(ROOT / rel, arcname=rel)
    print(f"Synced {APP_DIR} and built {DIST_ZIP} ({DIST_ZIP.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
