"""Mac-only adapter: fixed trusted analyzer, immutable synthetic input, sandboxed execution."""
import hashlib,json,os,pathlib,re,resource,shutil,signal,stat,subprocess,sys,time
P=pathlib.Path(os.environ["DIM0_268_PORTABLE_ROOT"]).resolve(strict=True)
PY=pathlib.Path(sys.executable).resolve()
SOURCE=P/'source'; FIXTURE=P/'synthetic-prepared'; RUNS=P/'runs'
HASHES={'scripts/metadata_cf_impact.py':'a03578ed087531837ca0e6d6068fb19d7dbe1e33590bbda816e576cfa1118c81','scripts/metadata_cf_report.py':'6d86eaa837ef0dc80399b09e5bb95d765dfcce1c1206a12c1111a9bdcbee8e43','scripts/metadata_cf_report_template.html':'5a4a589ab882aef7db41c243e49059bc0154ca3b3dd0df74e5ba48fb57d93403','portable.py':'a8c8f87d47bc078357f31e4504ed628b80fc189828a89329ca3a341fcdb39fbd'}
OUTPUTS=('impact.json','impact-report.html','impact-details.json')
def sha(f): return hashlib.sha256(f.read_bytes()).hexdigest()
def validate_source():
 assert {str(f.relative_to(SOURCE)) for f in SOURCE.rglob('*') if f.is_file()}==set(HASHES)
 for name,digest in HASHES.items():
  f=SOURCE/name
  assert not f.is_symlink() and f.is_file() and sha(f)==digest

def validate_prepared():
 manifest_path=P/'prepared-manifest.json'
 assert not manifest_path.is_symlink() and sha(manifest_path)==os.environ['DIM0_268_PORTABLE_MANIFEST_SHA256']
 manifest=json.loads(manifest_path.read_text())
 assert {str(f.relative_to(FIXTURE)) for f in FIXTURE.rglob('*') if f.is_file()}==set(manifest)
 for f in FIXTURE.rglob('*'):assert not f.is_symlink()
 for name,expected in manifest.items():
  f=FIXTURE/name; assert sha(f)==expected['sha256'] and f.stat().st_mtime_ns==expected['mtime_ns']
 return manifest

def profile(work):
 roots=(P/'python-closure.txt').read_text().splitlines(); assert all(x.startswith('/nix/store/') and pathlib.Path(x).is_dir() for x in roots)
 roots += [str(SOURCE),str(work),'/usr/lib','/System/Library']
 parents=sorted({str(k) for x in roots for k in pathlib.Path(x).parents})
 q=json.dumps
 return '(version 1)\n(deny default)\n(allow process-exec (literal '+q(str(PY))+'))\n(allow process-info* (target self))\n(allow sysctl-read)\n(allow mach-lookup (global-name "com.apple.system.logger"))\n(allow file-read-metadata)\n(allow file-read* '+ ' '.join('(subpath '+q(x)+')' for x in roots)+' (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/random"))\n(allow file-read-data '+ ' '.join('(literal '+q(x)+')' for x in parents)+')\n(allow file-write* (subpath '+q(str(work))+') (literal "/dev/null"))\n'

def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(20,20));resource.setrlimit(resource.RLIMIT_FSIZE,(16*1024*1024,16*1024*1024));resource.setrlimit(resource.RLIMIT_NOFILE,(64,64));resource.setrlimit(resource.RLIMIT_CORE,(0,0))

def capture_report(work, staged, name):
 # Read only one allowlisted regular file, with a hard read bound and no symlink following.
 limit=16*1024*1024
 fd=os.open(work/name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
 with os.fdopen(fd,'rb') as f:
  before=os.fstat(f.fileno())
  if not stat.S_ISREG(before.st_mode) or not 0<before.st_size<=limit:raise ValueError('invalid report file')
  data=f.read(limit+1)
  after=os.fstat(f.fileno())
  if len(data)!=before.st_size or len(data)>limit or after.st_size!=before.st_size or after.st_mtime_ns!=before.st_mtime_ns:raise ValueError('report changed while reading')
 out=staged/name
 fd=os.open(out,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(fd,'wb') as f:f.write(data)
 if out.read_bytes()!=data:raise ValueError('report copy mismatch')
 return {'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data)}

def main():
 if len(sys.argv)!=3 or sys.argv[1] not in ('demo','run') or not re.fullmatch(r'[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}',sys.argv[2]):raise ValueError('fixed mode and run ID required')
 mode,rid=sys.argv[1:];validate_source(); RUNS.mkdir(mode=0o700,exist_ok=True); run=RUNS/rid; run.mkdir(mode=0o700); work=run/'input'; staged=run/'report-staging'
 try:
  if mode=='run':
   manifest=validate_prepared();shutil.copytree(FIXTURE,work,copy_function=shutil.copy2)
   for n,m in manifest.items():assert sha(work/n)==m['sha256'] and (work/n).stat().st_mtime_ns==m['mtime_ns']
  else:work.mkdir(mode=0o700)
  policy=run/'policy.sb';policy.write_text(profile(work)); t=time.monotonic()
  env={'PATH':'/usr/bin:/bin','HOME':str(work),'TMPDIR':str(work),'LANG':'en_US.UTF-8','LC_ALL':'en_US.UTF-8','PYTHONUTF8':'1'}
  cmd=['/usr/bin/sandbox-exec','-f',str(policy),str(PY),'-I','-B',str(SOURCE/'portable.py'),mode,str(work)]
  proc=subprocess.Popen(cmd,cwd=work,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,preexec_fn=limits,start_new_session=True)
  try:stdout,stderr=proc.communicate(timeout=30)
  except subprocess.TimeoutExpired:
   os.killpg(proc.pid,signal.SIGKILL);proc.communicate();raise RuntimeError('timeout')
  if proc.returncode!=0:raise RuntimeError('analyzer exit '+str(proc.returncode)+': '+stderr.decode('utf-8','replace')[:1000])
  staged.mkdir(mode=0o700)
  reports={name:capture_report(work,staged,name) for name in OUTPUTS}
  # The Node adapter consumes these transient report bytes, commits Jazz, then deletes the entire run directory.
  shutil.rmtree(work)
  staged.rename(work)
  result={'run_id':rid,'mode':mode,'reports':reports,'stdout':stdout.decode('utf-8','replace')[:1000],'duration_ms':round((time.monotonic()-t)*1000)}
  print(json.dumps(result,ensure_ascii=False))
 except BaseException:
  # The Node caller owns final cleanup; never retain uncommitted inputs/reports.
  for directory in (staged,work):
   if directory.exists():shutil.rmtree(directory)
  raise
if __name__=='__main__':
 try:main()
 except Exception as e: print(type(e).__name__+': '+str(e),file=sys.stderr);sys.exit(1)
