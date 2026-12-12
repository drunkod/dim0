"""Install the private preview's scoped responsive layer in the isolated Vite output.

This separate final stage allows testing CSS against the exact built native bundle,
without changing the editor component or the PWA outside this isolated fixture.
"""
from pathlib import Path
import os
from hashlib import sha256
import re

root = Path(os.environ["VLAD_ROOT"]).resolve(strict=True)
assert re.fullmatch(r"dim0-vlad-native\.[a-zA-Z0-9]+",root.name)
dist = root / "web-dist"
index = dist / "index.html"
assert not dist.is_symlink() and index.resolve(strict=True).parent == dist
assert Path(os.environ["VLAD_REPO"]).resolve(strict=True) == root / "native-repo"
assert (root / "native-repo/webui/src/features/board/harness/node-types/applet/analyst-focus.tsx").exists()
assert re.fullmatch(r"http://localhost:\d+",os.environ["PATCHBOARD_PRIVATE_ORIGIN"])
assert os.environ["VITE_DIM0_268_PORTABLE_BOARD_ID"] == os.environ["DIM0_268_PORTABLE_BOARD_ID"]
css = Path(__file__).with_name("analyst-reflow.css").read_bytes()
asset = "analyst-reflow-" + sha256(css).hexdigest()[:16] + ".css"
link = '<link rel="stylesheet" data-analyst-reflow href="/' + asset + '">'
focus = Path(__file__).with_name("reveal-focus.mjs").read_bytes()
module = "analyst-keyboard-" + sha256(focus).hexdigest()[:16] + ".js"
assert not (dist / module).is_symlink()
(dist / module).write_bytes(focus)
script = '<script type="module" data-analyst-keyboard src="/' + module + '"></script>'
html = index.read_text()
assert html.count("</head>") == 1
html = re.sub(r'<link rel="stylesheet" data-analyst-reflow href="/analyst-reflow-[a-f0-9]{16}\.css">[\n]?', "", html)
html = re.sub(r'<script type="module" data-analyst-keyboard src="/analyst-keyboard-[a-f0-9]{16}\.js"></script>[\n]?', "", html)
assert "data-analyst-reflow" not in html and "data-analyst-keyboard" not in html
out = dist / asset
assert not out.is_symlink()
out.write_bytes(css)
new = index.with_suffix(".analyst.tmp")
assert not new.exists() and not new.is_symlink()
new.write_text(html.replace("</head>", link + "\n" + script + "\n</head>"))
new.replace(index)
assert index.read_text().count(script) == 1 and index.read_text().count(link) == 1 and out.read_bytes() == css
print("NATIVE_REFLOW_READY", asset)
