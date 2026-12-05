"""Real native window operations, no synthetic platform state."""
def window_actions(q):
    initial=q.wait(lambda s:q.has(s,"Minimize") and q.has(s,"Maximize") and q.has(s,"Close"),"title-row ready")
    q.save("window-initial",initial)
    def drag():
        w=q.snapshot()["window"]
        q.call("drag",w["width"]//2,20,w["width"]//2+45,60)
        moved=q.wait(lambda s:abs(s["window"]["x"]-w["x"])>10 or abs(s["window"]["y"]-w["y"])>10,"native drag changed position")
        q.save("window-drag",{"before":w,"after":moved["window"]})
    def minimize():
        before=q.snapshot()
        q.call("press","Minimize")
        after=q.wait(lambda s:s["minimized"] is True,"native minimized")
        q.save("window-minimize",{"before":before["window"],"after":after["window"],"minimized":True})
        q.call("restore-minimized")
        q.wait(lambda s:s["minimized"] is False and q.has(s,"Maximize"),"restore minimized")
    def maximize():
        before=q.snapshot()
        q.call("press","Maximize")
        maximum=q.wait(lambda s:q.has(s,"Restore") and s["window"]!=before["window"],"native maximize")
        q.call("press","Restore")
        after=q.wait(lambda s:q.has(s,"Maximize") and abs(s["window"]["width"]-before["window"]["width"])<=3 and abs(s["window"]["height"]-before["window"]["height"])<=3,"native restore")
        q.save("window-maximize-restore",{"before":before["window"],"maximized":maximum["window"],"restored":after["window"]})
    def fullscreen():
        before=q.snapshot()
        if before["fullscreen"] is None:raise RuntimeError("Native AXFullScreen unavailable; no permission or IPC changes")
        q.call("fullscreen","on")
        entered=q.wait(lambda s:s["fullscreen"] is True and not q.has(s,"Minimize"),"fullscreen title row hidden")
        q.call("fullscreen","off")
        left=q.wait(lambda s:s["fullscreen"] is False and q.has(s,"Minimize"),"fullscreen exited")
        q.save("window-fullscreen",{"before":before["window"],"entered":entered["window"],"left":left["window"]})
    actions=[("drag",drag),("minimize",minimize),("maximize-restore",maximize),("fullscreen",fullscreen)]
    for index,(name,run) in enumerate(actions):
        q.phase(name,run)
        # Recover only using normal native actions; never continue behind a
        # minimized/fullscreen window or with a different process.
        try:
            s=q.snapshot()
            if s["minimized"]:q.call("restore-minimized")
            if s["fullscreen"] is True:q.call("fullscreen","off")
            if q.has(q.snapshot(),"Restore"):q.call("press","Restore")
            q.wait(lambda s:s["frontmost"] and not s["minimized"] and s["fullscreen"] is not True and q.has(s,"Minimize"),"window recovered")
        except Exception as e:
            q.results.append({"phase":name+"-recovery","result":"not-qualified","error":str(e)})
            for remaining,_ in actions[index+1:]:
                q.results.append({"phase":remaining,"result":"not-executed","reason":"Safe recovery of exact window failed"})
            q.save("native-results",q.results)
            return False
    return all(r["result"]=="passed" for r in q.results if r["phase"] in {name for name,_ in actions})
