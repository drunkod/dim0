"""Generate the private synthetic-board-only native interpreter extension.
No Vlad code or fixture data is copied into the checkout by this script.
Run only in the isolated native-repo checkout beside a dim0-vlad-native.* root."""
from pathlib import Path
import sys
repo = Path(sys.argv[1]).resolve(strict=True)
assert repo.name == 'native-repo' and repo.parent.name.startswith('dim0-vlad-native.')
server = repo/'integrations/patchboard/apps/server'
def change(file, edits):
    old=file.read_text()
    for before, after in edits:
        assert old.count(before)==1, f'{file.name}: unexpected baseline around {before[:65]}'
        old=old.replace(before,after)
    file.write_text(old)
change(server/'scripts/portable-mac-runner.py',[
 ("OUTPUTS=('impact.json','impact-report.html','impact-details.json')",
"""OUTPUTS=('impact.json','impact-report.html','impact-details.json','bsl-analysis.json','bsl-analysis.html')
BSL=P/'bsl'
BSL_HASHES={
 'metadata_bsl_analysis.py':'b4245e2451292fdb69133fa95c50bbcf6b7b43f63e459d723bcff206688ff7b3',
 'metadata_bsl_report.py':'9d5132b8281a0e967fe74ff98c1aaf1a60203fc93d27fe2c46ce59b748ece851',
 'metadata_bsl_template.html':'d786fd043dcbe71935ab9af0cba2303276ce9b56106e0b58093bf8e15b55e2d7'}
def lexical(work, policy, env):
 assert not BSL.is_symlink() and BSL.is_dir()
 assert set(f.name for f in BSL.iterdir())==set(BSL_HASHES)
 for name,digest in BSL_HASHES.items():
  f=BSL/name
  assert not f.is_symlink() and f.is_file() and sha(f)==digest
 source='import sys,runpy; from pathlib import Path; p=Path(sys.argv[1]); w=Path(sys.argv[2]); sys.path.insert(0,str(p)); a=runpy.run_path(str(p/"metadata_bsl_analysis.py")); assert a["main"](["--run",str(w),"--output",str(w/"bsl-analysis.json")])==0; r=runpy.run_path(str(p/"metadata_bsl_report.py")); assert r["main"](["--run",str(w),"--source",str(w/"bsl-analysis.json"),"--output",str(w/"bsl-analysis.html")])==0'
 proc=subprocess.Popen(['/usr/bin/sandbox-exec','-f',str(policy),str(PY),'-I','-B','-c',source,str(BSL),str(work)],cwd=work,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,preexec_fn=limits,start_new_session=True)
 try: stdout,stderr=proc.communicate(timeout=10)
 except subprocess.TimeoutExpired:
  os.killpg(proc.pid,signal.SIGKILL);proc.communicate();raise RuntimeError('Lexical timeout')
 if proc.returncode:raise RuntimeError('lexical exit '+str(proc.returncode)+': '+stderr.decode('utf-8','replace')[:1000])"""),
 ("roots += [str(SOURCE),str(work),'/usr/lib','/System/Library']","roots += [str(SOURCE),str(BSL),str(work),'/usr/lib','/System/Library']"),
 ("  staged.mkdir(mode=0o700)","  lexical(work,policy,env)\n  staged.mkdir(mode=0o700)")
])
change(server/'src/portable-mac-interpreter.ts',[
 ('import {open,lstat,rm} from "node:fs/promises";','import {open,lstat,rm,mkdir,readFile,writeFile,rename} from "node:fs/promises";'),
 ('const filenames=["impact.json","impact-report.html","impact-details.json"] as const;',
 """const filenames=["impact.json","impact-report.html","impact-details.json","bsl-analysis.json","bsl-analysis.html"] as const;
const lexicalNames=["bsl-analysis.json","bsl-analysis.html"] as const;
const consoleId=process.env.DIM0_VLAD_CONSOLE_ID??"";
const consoleTemplate=process.env.DIM0_VLAD_CONSOLE_TEMPLATE??"";
const lexicalDir=join(store,"private-lexical");
type Lexical={name:typeof lexicalNames[number],bytes:number,sha256:string,data:string};
"""),
 ('"impact-details.json":reportSchema}).strict()', '"impact-details.json":reportSchema,"bsl-analysis.json":reportSchema,"bsl-analysis.html":reportSchema}).strict()'),
 ('const reportLinks=(r:Completed)=>r.artifacts.map(a=>({...a,url:reportUrl(r.runId,a.name)}));',
 """const sha=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
async function persistLexical(executionId:string,files:{name:string,bytes:Buffer,sha256:string}[]) {
  await mkdir(lexicalDir,{recursive:true,mode:0o700});
  const data=lexicalNames.map(name=>{const f=files.find(v=>v.name===name);if(!f)throw Error("lexical report missing");
    if(f.bytes.length>1024*1024||sha(f.bytes)!==f.sha256)throw Error("lexical report mismatch");
    return {name,bytes:f.bytes.length,sha256:f.sha256,data:f.bytes.toString("base64")};});
  const key=runUUID.parse(executionId), dest=join(lexicalDir,key+".json");
  const pending=dest+".tmp";
  await writeFile(pending,JSON.stringify(data),{mode:0o600,flag:"wx"});
  await rename(pending,dest);
}
async function loadLexical(executionId:string):Promise<Lexical[]> {
  const key=runUUID.parse(executionId), p=join(lexicalDir,key+".json");
  const fd=await open(p,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=await fd.stat();if(!stat.isFile()||stat.size>3*1024*1024)throw Error("invalid lexical receipt");
    const rows:Lexical[]=JSON.parse(await fd.readFile("utf8"));
    if(rows.length!==2)throw Error("missing lexical receipts");
    for(const name of lexicalNames){
      const f=rows.find(v=>v.name===name);if(!f)throw Error("invalid lexical file");
      const b=Buffer.from(f.data,"base64");if(!f.bytes||f.bytes!==b.length||f.sha256!==sha(b))throw Error("invalid lexical file");
    }
    return rows;
  }finally{await fd.close();}
}
async function reportLinks(r:Completed){
  const lexical=await loadLexical(r.executionId);
  return [...r.artifacts.map(a=>({...a,url:reportUrl(r.runId,a.name)})),...lexical.map(a=>({id:r.runId+":"+a.name,name:a.name,bytes:a.bytes,sha256:a.sha256,url:reportUrl(r.runId,a.name)}))];
}
async function syncConsole(db:Db,account:string,r:Completed,markdown:string) {
  if(!uuid.safeParse(consoleId).success||!isAbsolute(consoleTemplate))throw Error("No board console");
  const existing=await getCanvasEntity(db,board,account,consoleId);
  if(!existing||existing.kind!=="node"||existing.payload.style?.type!=="applet")throw Error("No native applet");
  const receipts=Array.from(markdown.matchAll(/^## (Demo|Prepared) — SUCCESS\\s+Run: ([a-f0-9-]{36})/gm),match=>({mode:match[1],id:match[2]}));
  if(!receipts.some(v=>v.id===r.runId))throw Error("Sheet receipt missing");
  const tpl=await readFile(consoleTemplate,"utf8");
  if(!tpl.includes('data={{"receipts":[]}}'))throw Error("Wrong template");
  const source=tpl.replace('data={{"receipts":[]}}','data={'+JSON.stringify({receipts})+'}');
  await patchCanvasMarkdown(db,{boardId:board,actorId:account,id:consoleId,expectedVersion:existing.version,requestId:randomUUID(),patch:{applet_source:source}});
}"""),
 ('...reportLinks(r).map(a=>','...(await reportLinks(r)).map(a=>'),
 ('38 original mock cards remain separate from real analyzer execution.','Two genuine lexical reports and three impact reports are published for the same synthetic execution; the six workflow stages are simulations.'),
 ('requestId:r.runId,patch:{content_markdown:markdown}});return "updated";',
  'requestId:r.runId,patch:{content_markdown:markdown}});await syncConsole(db,account,r,markdown);return "updated";'),
 ('function success(r:Completed,sheetStatus:string,duration:number,replayed:boolean){','async function success(r:Completed,sheetStatus:string,duration:number,replayed:boolean){'),
 ('reports:reportLinks(r),','reports:await reportLinks(r),'),
 ('   const result=await repository.download(account,rid,name);',
 """   if(name==="bsl-analysis.json"||name==="bsl-analysis.html"){
    await repository.read(account,rid,"impact.json");
    const run=await db.one(app.portableAnalyzerRuns.where({id:rid}));
    if(!run||run.boardId!==board)throw new CanvasPermissionDenied();
    const f=(await loadLexical(run.executionId)).find(x=>x.name===name);
    if(!f)throw Error("Lexical output unavailable");
    return new Response(Buffer.from(f.data,"base64"),{headers:{...safeHeaders,"content-type":"application/octet-stream","content-disposition":'attachment; filename="'+name+'"'}});
   }
   const result=await repository.download(account,rid,name);"""),
 ('   const files=await capture(r);','   const files=await capture(r);\n   await persistLexical(executionId,files);'),
 ('manifestSha256:manifestSha}}:{}),files});','manifestSha256:manifestSha}}:{}),files:files.filter(f=>!f.name.startsWith("bsl-"))});')
])
