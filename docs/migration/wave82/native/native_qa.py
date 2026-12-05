import json,os,subprocess,sys,time,traceback
from pathlib import Path
from window_actions import window_actions
from local_restart import local_restart
from account_route import account_route
from connection_boundary import connection_boundary

class QA:
    def __init__(self,scratch,probe):
        self.scratch=Path(scratch).resolve()
        self.probe=Path(probe).resolve()
        self.bundle=(self.scratch/"native-bundle-id").read_text().strip()
        self.app=Path((self.scratch/"native-app-path").read_text().strip()).resolve()
        assert self.bundle.startswith("com.sashai.wave82.") and self.app.is_relative_to(self.scratch)
        self.evidence=self.scratch/"native-evidence"
        self.evidence.mkdir(exist_ok=False)
        self.results=[]
    def call(self,action,*args):
        p=subprocess.run([str(self.probe),self.bundle,str(self.app),action,*map(str,args)],text=True,capture_output=True,timeout=20)
        if p.returncode:raise RuntimeError(action+": "+p.stderr.strip())
        return json.loads(p.stdout)
    def snapshot(self):return self.call("snapshot")
    def until(self,fn,ok,label,seconds=25):
        limit=time.monotonic()+seconds
        last=None
        while time.monotonic()<limit:
            try:
                last=fn()
                if ok(last):return last
            except (RuntimeError,sqlite_error) as e:
                last=str(e)
            time.sleep(.25)
        if isinstance(last,dict):self.save("last-"+str(len(self.results)),last)
        raise RuntimeError("Timed out: "+label+"; "+(str(last)[:180] if not isinstance(last,dict) else "snapshot saved"))
    def wait(self,ok,label,seconds=25):return self.until(self.snapshot,ok,label,seconds)
    def matches(self,s,name,any_role=False):
        return [r for r in s.get("elements",[]) if name in r["labels"] and (any_role or r["role"] in ["AXButton","AXLink","AXMenuItem","AXCheckBox"])]
    def find(self,s,name,any_role=False):
        found=self.matches(s,name,any_role)
        return found[0] if len(found)==1 else None
    def has(self,s,name):
        return bool(self.matches(s,name,True))
    def save(self,name,body):
        (self.evidence/(name+".json")).write_text(json.dumps(body,indent=2)+"\n")
    def screenshot(self,name):
        s=self.snapshot()
        wid=s.get("windowId")
        if wid is None:return
        subprocess.run(["/usr/sbin/screencapture","-x","-l",str(wid),str(self.evidence/(name+".png"))],check=True,timeout=15)
    def phase(self,name,fn):
        try:
            fn()
            self.results.append({"phase":name,"result":"passed"})
        except Exception as e:
            self.results.append({"phase":name,"result":"not-qualified","error":str(e)})
            try:self.save("failure-"+name,self.snapshot());self.screenshot("failure-"+name)
            except Exception:pass
        self.save("native-results",self.results)
        print("WAVE82_NATIVE_PHASE",json.dumps(self.results[-1]),flush=True)
    def launch(self,label="launch"):
        assert self.call("locate")==[]
        subprocess.run(["/usr/bin/open","-n",str(self.app)],check=True,timeout=20)
        self.until(lambda:self.call("locate"),lambda p:len(p)==1,"one disposable native app",30)
        # No blind gestures or menu traversal if the remote GUI cannot
        # activate the exact app / expose the actual native AXWindow.
        self.call("activate")
        s=self.wait(lambda state:self.has(state,"New Board") and self.has(state,"Minimize"),"real local launch",45)
        self.save(label,s);self.screenshot("native-"+label)
    def restart(self):
        self.call("quit")
        self.until(lambda:self.call("locate"),lambda p:p==[],"graceful exit")
        self.launch("restart")

def focus_layout(q):
    for w,h in [(900,600),(1440,900)]:
        q.call("resize",w,h)
        s=q.wait(lambda state:abs(state["window"]["width"]-w)<=3 and abs(state["window"]["height"]-h)<=3,"exact native logical size")
        controls={}
        for name in ["Toggle Sidebar","Minimize","Maximize","Close"]:
            el=q.find(s,name)
            assert el and el.get("rect"),"Missing native control "+name
            r=el["rect"];win=s["window"]
            assert r["x"]>=win["x"]-1 and r["y"]>=win["y"]-1 and r["x"]+r["width"]<=win["x"]+win["width"]+1 and r["y"]+r["height"]<=win["y"]+win["height"]+1
            controls[name]=r
        q.call("activate")
        focused=[]
        for _ in range(24):
            q.call("key","tab");time.sleep(.07)
            f=q.snapshot().get("focused",{});focused+=f.get("labels",[])
            if all(n in focused for n in ["Minimize","Maximize","Close"]):break
        assert all(n in focused for n in ["Minimize","Maximize","Close"]),"Native Tab did not reach all window controls"
        q.call("press","Toggle Sidebar")
        opened=q.wait(lambda state:q.has(state,"Local boards"),"native sidebar reachable")
        q.save("native-layout-"+str(w),{"window":opened["window"],"controls":controls,"keyboardLabels":focused,"sidebar":True,"signedInAccountControls":False})
        q.screenshot("native-layout-"+str(w))
        if q.has(opened,"Close sidebar"):q.call("press","Close sidebar")

if __name__=="__main__":
    import sqlite3
    sqlite_error=sqlite3.Error
    q=QA(sys.argv[1],sys.argv[2])
    fresh=Path.home()/"Library/Application Support"/q.bundle
    assert not fresh.exists(),"Disposable application data directory already exists"
    assert q.call("locate")==[]
    try:
        q.phase("native-launch",q.launch)
        if not q.results or q.results[-1]["result"]!="passed":raise RuntimeError("Native UI launch qualification blocked; stop downstream gestures")
        q.phase("window-actions",lambda:window_actions(q))
        q.phase("local-restart",lambda:local_restart(q))
        q.phase("account-route",lambda:account_route(q))
        q.phase("connection-boundary",lambda:connection_boundary(q))
        q.phase("focus-layout",lambda:focus_layout(q))
        def close():
            before=q.snapshot()
            q.call("press","Close")
            q.until(lambda:q.call("locate"),lambda p:p==[],"custom Close exited app")
            q.save("native-close",{"before":before["window"],"closed":True})
        q.phase("close-last",close)
    finally:
        if q.call("locate"):
            try:
                q.call("quit")
                q.until(lambda:q.call("locate"),lambda p:p==[],"graceful cleanup")
            except Exception as e:q.results.append({"phase":"cleanup","result":"not-qualified","error":str(e)})
        q.save("native-results",q.results)
    sys.exit(0 if q.results and all(r["result"]=="passed" for r in q.results) else 1)
