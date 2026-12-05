import json,sqlite3
from pathlib import Path

def read_local(q):
    db=Path.home()/"Library/Application Support"/q.bundle/"dim0.db"
    assert db.is_file() and q.bundle.startswith("com.sashai.wave82."),"No disposable native database"
    with sqlite3.connect(db.resolve().as_uri()+"?mode=ro",uri=True,timeout=2) as c:
        boards=[json.loads(r[0]) for r in c.execute("SELECT data FROM boards ORDER BY id")]
        ops=[json.loads(r[0]) for r in c.execute("SELECT data FROM oplog ORDER BY seq")]
        snapshots=[json.loads(r[0]) for r in c.execute("SELECT data FROM snapshots")]
    return {"boards":boards,"oplog":ops,"snapshots":snapshots}

def local_restart(q):
    q.wait(lambda s:q.has(s,"New Board"),"local dashboard ready")
    initial=read_local(q)
    assert not initial["boards"],"fixture profile was not empty"
    q.call("press","New Board")
    q.wait(lambda s:q.has(s,"Note"),"native board toolbar")
    created=q.until(lambda:read_local(q),lambda d:len(d["boards"])==1,"one native local board")
    board=created["boards"][0]
    assert board["kind"]=="local-only"
    board_id=board["id"]
    q.call("press","Note")
    w=q.snapshot()["window"]
    q.call("drag",round(w["width"]*.39),round(w["height"]*.34),round(w["width"]*.65),round(w["height"]*.60))
    def note_ids(d):
        return [op["node"]["id"] for r in d["oplog"] if r["boardId"]==board_id for op in r["batch"]["ops"] if op["type"]=="node.add" and op["node"]["type"]=="sheet"]
    after=q.until(lambda:read_local(q),lambda d:len(note_ids(d))==1,"one native Sheet note")
    note_id=note_ids(after)[0]
    q.call("key","escape")
    s=q.wait(lambda s:q.has(s,"Empty sheet") or q.has(s,"Double-click to edit"),"native empty sheet")
    el=q.find(s,"Empty sheet",any_role=True) or q.find(s,"Double-click to edit",any_role=True)
    assert el and el.get("rect"),"No accessible native note editor geometry"
    r=el["rect"];w=s["window"]
    q.call("click",round(r["x"]+r["width"]/2-w["x"]),round(r["y"]+r["height"]/2-w["y"]),2)
    body="Wave82 local native restart"
    q.call("key","select-all");q.call("key","backspace");q.call("type",body);q.call("key","escape")
    def committed(d):
        return any(op.get("type")=="node.update" and op.get("id")==note_id and op.get("patch",{}).get("content")==body for row in d["oplog"] if row["boardId"]==board_id for op in row["batch"]["ops"]) or any(body in json.dumps(r) and note_id in json.dumps(r) for r in d["snapshots"])
    saved=q.until(lambda:read_local(q),committed,"canonical native note body saved")
    q.save("local-before-restart",{"boardId":board_id,"noteId":note_id,"body":body,"canonical":saved})
    q.screenshot("native-local-before")
    q.restart()
    q.wait(lambda s:q.has(s,board["title"]),"same profile local board card")
    q.call("press",board["title"])
    q.wait(lambda s:q.has(s,body),"same saved body visible after native restart")
    reopened=read_local(q)
    assert [b["id"] for b in reopened["boards"]]==[board_id] and committed(reopened)
    q.save("local-after-restart",{"boardId":board_id,"noteId":note_id,"body":body,"canonical":reopened,"sameProfile":True})
    q.screenshot("native-local-after")
