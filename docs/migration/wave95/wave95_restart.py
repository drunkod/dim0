"""Single disposable board identity proof; no existing profile may be reused."""
from local_restart import read_local

def board_restart(q):
    assert not read_local(q)["boards"], "Profile not fresh"
    q.call("press", "New Board")
    q.wait(lambda s: q.has(s,"Note"), "native board toolbar")
    created=q.until(lambda:read_local(q),lambda d:len(d["boards"])==1,"one board")
    board=created["boards"][0]
    assert board["kind"]=="local-only"
    board_id=board["id"]
    q.save("local-board-created", {"id":board_id,"title":board["title"],"kind":board["kind"]})
    q.restart()
    q.wait(lambda s:q.has(s,board["title"]), "same saved board card after restart")
    q.call("press",board["title"])
    q.wait(lambda s:q.has(s,"Note"), "reopened native board")
    current=read_local(q)["boards"]
    assert len(current)==1 and current[0]["id"]==board_id and current[0]["kind"]=="local-only"
    q.save("local-board-reopened", {"id":board_id,"sameId":True,"sameProfile":True,"boardCount":1})
