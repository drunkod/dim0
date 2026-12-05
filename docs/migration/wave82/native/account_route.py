def account_route(q):
    # Navigate using the current native sidebar, not a remote-origin WebView
    # or injected session. The isolated packaged app has no API override.
    s=q.snapshot()
    if not q.has(s,"New Board"):
        q.call("press","Toggle Sidebar")
        q.wait(lambda state:q.has(state,"Local boards"),"native local sidebar")
        q.call("press","Local boards")
    s=q.wait(lambda state:q.has(state,"New Board"),"native dashboard")
    for label in ["Minimize","Maximize","Close"]:
        assert len(q.matches(s,label))==1, "Duplicate/missing native title control: "+label
    result=q.wait(lambda state:q.has(state,"Account connection unavailable. Local boards still work.") or q.has(state,"Sign in to sync and share"),"native account probe settled")
    unavailable=q.has(result,"Account connection unavailable. Local boards still work.")
    q.save("native-account-route",{"packagedNative":True,"dashboard":True,"titleControls":1,"accountUnavailable":unavailable,
        "signInControl":q.has(result,"Sign in to sync and share"),"syncedBoardsQualified":False,
        "settingsQualified":False,"signOutQualified":False,
        "reason":"Packaged Jazz routes use window.location.origin; no approved native remote transport binding."})
    q.screenshot("native-account-dashboard")
    raise RuntimeError("Signed-in native acceptance blocked by packaged same-origin Jazz transport; no remote profile or new permission used")
