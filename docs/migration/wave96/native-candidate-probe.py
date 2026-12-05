"""Run one exact-source disposable ARM64 candidate, with separately gated gestures."""
import hashlib, json, plistlib, sqlite3, subprocess, sys, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"wave82"/"native"))
import native_qa
from local_restart import read_local
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"wave95"))
from wave95_restart import board_restart
from native_chrome import window_actions
native_qa.sqlite_error=sqlite3.Error

scratch=Path(sys.argv[1]).resolve()
probe=Path(sys.argv[2]).resolve()
evidence=Path(sys.argv[3]).resolve()
assert scratch.name.startswith("sashai-wave82.") and scratch.parent==Path("/private/tmp")
bundle=(scratch/"native-bundle-id").read_text().strip()
app=Path((scratch/"native-app-path").read_text().strip()).resolve()
assert bundle.startswith("com.sashai.wave82.") and app.is_relative_to(scratch) and app.suffix==".app"
info=plistlib.loads((app/"Contents/Info.plist").read_bytes())
assert info["CFBundleIdentifier"]==bundle
binary=app/"Contents/MacOS"/info["CFBundleExecutable"]
assert binary.is_file()
def digest(path):
    with path.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
provenance=json.loads((scratch/"candidate-source.json").read_text())
assert provenance["binarySha256"]==digest(binary)
assert provenance["bundle"]==bundle
evidence.mkdir(exist_ok=False)
class QA(native_qa.QA):
    def __init__(self):
        self.scratch=scratch;self.probe=probe;self.bundle=bundle;self.app=app;self.evidence=evidence;self.results=[]
    def restart(self):
        assert digest(binary)==provenance["binarySha256"]
        super().restart()
        assert digest(binary)==provenance["binarySha256"]
q=QA()
result={"source":provenance,"bundle":bundle,"architecture":subprocess.check_output(["/usr/bin/file","-b",str(binary)],text=True).strip(),"stages":[],"localRestart":False,"chromeQualified":False}
def record(stage,**fields):
    result["stages"].append({"stage":stage,**fields})
    q.save("native-startup-result",result)
    print("WAVE96_NATIVE",stage,json.dumps(fields),flush=True)
def db_summary():
    path=Path.home()/"Library/Application Support"/bundle/"dim0.db"
    if not path.is_file():return {"exists":False}
    with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=2) as c:
        tables={r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        return {"exists":True,"tables":sorted(tables),"counts":{k:c.execute("SELECT COUNT(*) FROM "+k).fetchone()[0] for k in ("boards","oplog","snapshots") if k in tables}}
launched=False
try:
    assert q.call("locate")==[],"Existing disposable process found; will not disturb it"
    assert not db_summary()["exists"],"Not a fresh disposable profile"
    record("prelaunch",database=db_summary())
    subprocess.run(["/usr/bin/open","-n","--stdout",str(evidence/"native.stdout"),"--stderr",str(evidence/"native.stderr"),str(app)],check=True,timeout=20);launched=True
    ids=q.until(lambda:q.call("locate"),lambda v:len(v)==1,"one disposable process",15)
    record("process-launch",pid=ids[0])
    record("window-before-activation",**q.call("diagnose"))
    try:q.call("activate");record("activation",passed=True)
    except Exception as e:record("activation",passed=False,error=str(e))
    record("window-after-activation",**q.call("diagnose"))
    snapshot=None;error=None;conditions={"window":False,"frontmost":False,"newBoard":False,"minimize":False}
    for attempt in range(8):
        try:
            snapshot=q.snapshot()
            conditions={"window":True,"frontmost":bool(snapshot.get("frontmost")),"newBoard":q.has(snapshot,"New Board"),"minimize":q.has(snapshot,"Minimize")}
            q.save("window-last",snapshot)
            if all(conditions.values()):break
            error="Native readiness conditions incomplete"
        except Exception as e:error=str(e)
        if attempt<7:time.sleep(1)
    if snapshot is None or not all(conditions.values()):
        record("usable-native-window",passed=False,error=error,conditions=conditions,database=db_summary())
        result["firstFailure"]="usable-native-window"
        record("window-final-diagnosis",**q.call("diagnose"))
        for phase in ["drag","minimize","maximize-restore","fullscreen","local-board-restart"]:
            record(phase,passed=False,executed=False,reason="No qualified exact foreground window")
    else:
        record("usable-native-window",passed=True,conditions=conditions,window=snapshot["window"],database=db_summary())
        assert not read_local(q)["boards"],"Existing fixture boards; do not overwrite"
        try:
            result["chromeQualified"]=window_actions(q)
            record("window-actions",passed=result["chromeQualified"],results=q.results)
        except Exception as e:record("window-actions",passed=False,error=str(e),results=q.results)
        try:
            ready=q.wait(lambda s:s["frontmost"] and not s["minimized"] and s["fullscreen"] is not True and q.has(s,"New Board") and q.has(s,"Minimize"),"safe board restart window")
            assert ready["pid"]==ids[0]
            board_restart(q)
            result["localRestart"]=True;record("local-board-restart",passed=True)
        except Exception as e:
            result["firstFailure"]="local-board-restart";record("local-board-restart",passed=False,error=str(e))
except Exception as e:
    result.setdefault("firstFailure","setup-or-launch")
    record(result["firstFailure"],passed=False,error=str(e))
finally:
    if launched:
        try:
            if q.call("locate"):q.call("quit")
            q.until(lambda:q.call("locate"),lambda v:v==[],"graceful exit",10)
            record("cleanup",passed=True)
        except Exception as e:record("cleanup",passed=False,error=str(e))
    q.save("native-startup-result",result)
sys.exit(0 if result["localRestart"] and result["chromeQualified"] and result["stages"][-1].get("passed") else 1)
