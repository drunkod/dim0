"""Install the exact five-file native chat receipt contract in this isolated build only."""
from pathlib import Path
import sys
repo = Path(sys.argv[1]).resolve(strict=True)
assert repo.name == "native-repo" and repo.parent.name.startswith("dim0-vlad-native.")
path = repo / 'webui/src/features/agent/jazz/portable-mac-demo.ts'
s = path.read_text()
needle = '   if(!Array.isArray(result.reports)||result.reports.length!==3||!['
assert s.count(needle) == 1
s = s.replace(needle, '''   const names=["impact.json","impact-report.html","impact-details.json","bsl-analysis.json","bsl-analysis.html"]
   if(!/^[a-f0-9-]{36}$/.test(result.run_id)||!Array.isArray(result.reports)||result.reports.length!==names.length||
      !names.every(name=>result.reports.some((r:{name:string})=>r.name===name))||![''')
needle = 'u.searchParams.get("board_id")!==board)'
assert s.count(needle) == 1
s = s.replace(needle, '''u.searchParams.get("board_id")!==board||
      u.searchParams.get("run_id")!==result.run_id||u.searchParams.get("name")!==r.name||!Number.isSafeInteger(r.bytes)||r.bytes<1||!/^[a-f0-9]{64}$/.test(r.sha256))''')
path.write_text(s)
