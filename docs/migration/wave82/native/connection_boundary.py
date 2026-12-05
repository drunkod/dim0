def connection_boundary(q):
    s=q.wait(lambda state:q.has(state,"New Board"),"local workspace remains usable")
    assert q.has(s,"Minimize") and q.has(s,"Maximize") and q.has(s,"Close")
    q.save("native-connection-boundary",{"localDashboardUsable":True,"offlineIndicatorVisible":q.has(s,"Offline"),
        "signedInBackendStopRestartQualified":False,"verifiedNativeSession":False,
        "reason":"JazzDesktopConnectionIndicator probes relative /patchboard-private/api/me and shows Offline only after verified identity. Packaged native origin has no approved backend binding."})
    raise RuntimeError("Cannot qualify signed-in connection transition without native session transport")
