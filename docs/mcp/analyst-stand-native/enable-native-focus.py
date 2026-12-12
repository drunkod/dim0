"""Install native focus behavior into a fresh, isolated DIM0 checkout only."""
import sys
import shutil
import json
from pathlib import Path
from hashlib import sha1

repo = Path(sys.argv[1]).resolve(strict=True)
assert repo.name == "native-repo" and repo.parent.name.startswith("dim0-vlad-native.")
kit = Path(__file__).parent
board = repo / 'webui/src/features/board'
h = board / 'harness'
target = h / 'node-types/applet'


def read(path, expected):
    b = path.read_bytes()
    assert sha1(b'blob %d\0' % len(b) + b).hexdigest() == expected, path
    return b.decode()


view = target / 'view.tsx'
s = read(view,'3ef464b4f41ee977437c88f756b4c028e7e1870c')
s = 'import { AnalystFocus } from "./analyst-focus"\nimport { portableDemoBoard } from "@/features/agent/jazz/portable-mac-demo"\n' + s
s = s.replace('onPersist={persistState} className="h-full w-full"', 'onPersist={persistState} className="min-h-full w-full"')
s = s.replace('className="pointer-events-none relative h-full w-full select-none"', 'className={cn("pointer-events-none relative h-full w-full select-none", portableDemoBoard(data.graphUid ?? "") && "analyst-native")}')
s = s.replace('        <div\n          ref={bodyRef}', '        <AnalystFocus board={data.graphUid} id={noteId} label={label}>\n        <div\n          ref={bodyRef}')
s = s.replace('        </div>\n      </div>\n\n      {/* Green', '        </div>\n        </AnalystFocus>\n      </div>\n\n      {/* Green')
assert '</AnalystFocus>' in s
view.write_text(s)
for n in ['analyst-focus.tsx','analyst-focus.css']:
    shutil.copyfile(kit/n,target/n)

# Let Vite collect the classes declared on the actual native templates, not only
# those that happened to be used by unrelated UI components in the web build.
pieces = [json.loads(p.read_text()) for p in sorted(kit.glob('vlad-native-*.json'))]
assert len(pieces) == 24
(target/'analyst-classes.txt').write_text('\n'.join(n['source'] for m in pieces for n in m['nodes'] if n['kind']=='applet')+'\n'+(kit/'console.jsx').read_text())
css=repo/'webui/src/index.css'
css.write_text(css.read_text().replace('@import "tw-animate-css";', '@import "tw-animate-css";\n@source "./features/board/harness/node-types/applet/analyst-classes.txt";'))

preview = h / 'chrome/node-surface-host/applet-panel.tsx'
s=read(preview, '7f4e3c2c8bbe75fe364cc9459ffbc786c7082651')
s='import { portableDemoBoard } from "@/features/agent/jazz/portable-mac-demo"\n'+s
s=s.replace('className={SURFACE_PANEL_CLASS} onClick=', 'className={SURFACE_PANEL_CLASS + (portableDemoBoard(data.graphUid ?? "") ? " analyst-preview" : "")} onClick=')
s=s.replace('className="w-full" />','className="w-full shrink-0" />')
preview.write_text(s)

center = h / 'canvas/use-center-from-url.ts'
s=read(center, '40ef8413888f14806752f78feadadc23b4ee94b7')
s='import { portableDemoLocation } from "@/features/agent/jazz/portable-mac-demo"\n'+s
s=s.replace('      stripCenter()\n      return\n    }\n\n    // Multi-node', '''      // An explicit task link must restore the same native working surface on reload.
      if (node.type !== "applet" || !portableDemoLocation()) stripCenter()
      return
    }

    // Multi-node''')
assert 'if (node.type !== "applet"' in s
center.write_text(s)

answer = board / 'components/flow/floating-assistant/answer-card-view.tsx'
s=read(answer,'4c1dcda45b111093f598104c63d9668b2f3a04d6')
s='import { portableDemoLocation } from "@/features/agent/jazz/portable-mac-demo"\n'+s
s=s.replace('  const { t } = useCopy()', '''  const { t } = useCopy()
  const receipt = native && portableDemoLocation() && text.match(/Portable Pipeline (Demo|Prepared) — SUCCESS/)
  if (receipt) {
    return <button type="button" className="absolute right-4 top-16 z-[60] rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground shadow-sm"
      onClick={onOpenFullSheet} aria-label={receipt[1] + " · 5 файлов · открыть ответ в чате"}>
      {receipt[1]} · 5 файлов
    </button>
  }''')
answer.write_text(s)
