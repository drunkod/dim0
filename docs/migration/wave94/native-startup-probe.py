"""Run the corrected Wave82 probe against ONLY the existing disposable bundle."""
import json, plistlib, sqlite3, subprocess, sys, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"wave82"/"native"))
import native_qa
from local_restart import local_restart, read_local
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
evidence.mkdir(exist_ok=False)
class QA(native_qa.QA):
    def __init__(self):
        self.scratch=scratch;self.probe=probe;self.bundle=bundle;self.app=app;self.evidence=evidence;self.results=[]
q=QA()
result={"bundle":bundle,"architecture":subprocess.check_output(["/usr/bin/file","-b",str(binary)],text=True).strip(),"stages":[],"localRestart":False}
def record(stage,**fields):
    result["stages"].append({"stage":stage,**fields})
    q.save("native-startup-result",result)
    print("WAVE94_NATIVE",stage,json.dumps(fields),flush=True)
def db_summary():
    path=Path.home()/"Library/Application Support"/bundle/"dim0.db"
    if not path.is_file():return {"exists":False}
    with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=2) as c:
        tables={r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        return {"exists":True,"tables":sorted(tables),"counts":{k:c.execute("SELECT COUNT(*) FROM "+k).fetchone()[0] for k in ("boards","oplog","snapshots") if k in tables}}
launched=False
try:
    assert q.call("locate")==[],"Existing disposable process found; will not disturb it"
    record("prelaunch",database=db_summary())
    subprocess.run(["/usr/bin/open","-n",str(app)],check=True,timeout=20);launched=True
    ids=q.until(lambda:q.call("locate"),lambda v:len(v)==1,"one disposable process",15)
    record("process-launch",pid=ids[0])
    try:q.call("activate");record("activation",passed=True)
    except Exception as e:record("activation",passed=False,error=str(e))
    snapshot=None;error=None
    for attempt in range(8):
        try:
            snapshot=q.snapshot()
            if q.has(snapshot,"New Board") and q.has(snapshot,"Minimize") and snapshot.get("frontmost"):
                break
            error="Native window found, but local dashboard controls/frontmost condition not ready"
        except Exception as e:error=str(e)
        if attempt<7:time.sleep(1)
    if snapshot is None or not(q.has(snapshot,"New Board") and q.has(snapshot,"Minimize") and snapshot.get("frontmost")):
        record("usable-native-window",passed=False,error=error,database=db_summary())
        result["firstFailure"]="usable-native-window"
    else:
        record("usable-native-window",passed=True,window=snapshot["window"],database=db_summary())
        assert not read_local(q)["boards"],"Existing fixture boards; do not overwrite"
        try:
            local_restart(q)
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
sys.exit(0 if result["localRestart"] else 1)
