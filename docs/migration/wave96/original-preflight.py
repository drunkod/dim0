"""Read-only preflight of the pinned, disposable original source archive.

No credential stores, real accounts, existing DB volumes or unrelated
Docker contexts are used. Stop before launching services on any failed gate.
"""
import hashlib,json,os,shutil,subprocess,sys
from pathlib import Path
original=Path(sys.argv[1]).resolve()
archive=Path(sys.argv[2]).resolve()
output=Path(sys.argv[3]).resolve()
pinned="1bf00bae37bf06234271b6e16e014f2395b3d335"
assert archive.name=="original-source" and archive.parent.name.startswith("wave96-")
assert not (archive/".git").exists() and not (archive/".env").exists()
assert subprocess.check_output(["git","-C",str(original),"rev-parse","HEAD"],text=True).strip()==pinned
assert not subprocess.check_output(["git","-C",str(original),"status","--porcelain"],text=True).strip()
files=["README.md","Makefile",".env.sample","build/docker-compose.yml","backend/pyproject.toml","webui/src/features/board/components/board-view.tsx","webui/src/features/agent/screens/chat-screen.tsx"]
hashes={}
for name in files:
    expected=subprocess.check_output(["git","-C",str(original),"show",pinned+":"+name])
    actual=(archive/name).read_bytes()
    assert actual==expected,name
    hashes[name]=hashlib.sha256(actual).hexdigest()
result={"originalRevision":pinned,"archiveHashes":hashes,"freshArchive":True,"checks":[],"servicesStarted":False,"signedInBoard":False,"freshAccountCreated":False}
def check(name,cmd):
    try:
        # Only documented sample configuration is passed to Compose.
        env={"PATH":os.environ.get("PATH",""),"HOME":str(Path.home()),"LANG":"C","ENVFILE":".env.sample"}
        p=subprocess.run(cmd,cwd=archive,env=env,text=True,capture_output=True,timeout=20)
        row={"name":name,"exit":p.returncode,"stdout":p.stdout.strip()[:2000],"stderr":p.stderr.strip().replace(str(Path.home()),"~")[:2000]}
    except (OSError,subprocess.TimeoutExpired) as e:
        row={"name":name,"exit":1,"stderr":str(e).replace(str(Path.home()),"~")[:2000]}
    result["checks"].append(row)
    print("WAVE96_ORIGINAL",name,row["exit"],flush=True)
    return row
compose=check("compose-version",["docker","compose","version","--short"])
if compose["exit"]==0:
    services=check("documented-dev-service-config",["docker","compose","-p","sashai-wave96-original","-f","build/docker-compose.yml","--env-file",".env.sample","--profile","dev","config","--services"])
else:services={"exit":1}
daemon=check("docker-daemon",["docker","info","--format","{{.ServerVersion}}"])
result["uvAvailable"]=shutil.which("uv") is not None
result["firstBlocker"]="docker-daemon" if daemon["exit"] else "compose-config" if services["exit"] else "uv" if not result["uvAvailable"] else "disposable-service-isolation-not-established"
# Original compose uses explicit container_name and host ports; no automatic
# service start in an existing context, even if a daemon becomes reachable.
output.write_text(json.dumps(result,indent=2)+chr(10))
print("WAVE96_ORIGINAL_BLOCKED",result["firstBlocker"],flush=True)
sys.exit(1)
