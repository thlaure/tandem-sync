"""Regenerate demo/*.html from the real extension pages (swaps the script for demo/harness.js).

Usage: python3 scripts/make-demo.py   (then serve the repo root, e.g. python3 -m http.server)
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

for page in ("popup", "options"):
    src = (ROOT / "src" / page / f"{page}.html").read_text()
    src = src.replace('<html lang="en">', f'<html lang="en" data-page="{page}">')
    src = src.replace('href="../styles.css"', 'href="../dist/chrome/styles.css"')
    src = re.sub(r'<script type="module" src="[^"]+"></script>', '<script type="module" src="harness.js"></script>', src)
    if page == "popup":
        src = src.replace(
            "</head>",
            "  <style>html { background: #0d0e14; } body.popup { margin: 24px; box-shadow: 0 0 0 1px #414868, 0 8px 24px rgb(0 0 0 / 0.5);"
            " overflow: hidden; }</style>\n  </head>",
        )
    else:
        src = src.replace("  </body>", '    <p><a href="popup.html">← back to popup (demo)</a></p>\n  </body>')
    (ROOT / "demo" / f"{page}.html").write_text(src)
    print(f"wrote demo/{page}.html")
