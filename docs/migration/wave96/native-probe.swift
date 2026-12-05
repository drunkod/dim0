import AppKit
import ApplicationServices
import Foundation

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}
func out(_ value: Any) {
    do {
        let data = try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys])
        print(String(decoding: data, as: UTF8.self))
    } catch { fail("JSON encoding failed: \(error)") }
}
func attr(_ el: AXUIElement, _ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(el, key as CFString, &value) == .success ? value : nil
}
func string(_ el: AXUIElement, _ key: String) -> String? {
    attr(el,key) as? String
}
func element(_ value: CFTypeRef?) -> AXUIElement? {
    guard let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    return (value as! AXUIElement)
}
func point(_ el: AXUIElement) -> CGPoint? {
    guard let v = attr(el,kAXPositionAttribute), CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
    var p = CGPoint.zero
    return AXValueGetValue(v as! AXValue,.cgPoint,&p) ? p : nil
}
func size(_ el: AXUIElement) -> CGSize? {
    guard let v = attr(el,kAXSizeAttribute), CFGetTypeID(v) == AXValueGetTypeID() else { return nil }
    var p = CGSize.zero
    return AXValueGetValue(v as! AXValue,.cgSize,&p) ? p : nil
}
func rect(_ el: AXUIElement) -> [String:Double]? {
    guard let p = point(el), let s = size(el) else { return nil }
    return ["x":p.x,"y":p.y,"width":s.width,"height":s.height]
}
func children(_ el: AXUIElement) -> [AXUIElement] {
    attr(el,kAXChildrenAttribute) as? [AXUIElement] ?? []
}
func nodes(_ root: AXUIElement, _ limit: Int = 1500) -> [AXUIElement] {
    var queue = [root]
    var all: [AXUIElement] = []
    while !queue.isEmpty && all.count < limit {
        let next = queue.removeFirst()
        if all.contains(where: { CFEqual($0,next) }) { continue }
        all.append(next)
        queue.append(contentsOf:children(next).prefix(limit))
    }
    return all
}
func labels(_ el: AXUIElement) -> [String] {
    [kAXTitleAttribute,kAXDescriptionAttribute,kAXValueAttribute,kAXHelpAttribute]
      .compactMap { string(el,$0) }.filter { !$0.isEmpty }.map { String($0.prefix(300)) }
}
func describe(_ el: AXUIElement) -> [String:Any] {
    var row: [String:Any] = ["role":string(el,kAXRoleAttribute) ?? "", "labels":labels(el)]
    if let r = rect(el) { row["rect"] = r }
    if let enabled = attr(el,kAXEnabledAttribute) as? Bool { row["enabled"] = enabled }
    if let value = attr(el,kAXURLAttribute) as? URL { row["url"] = value.absoluteString }
    return row
}
func set(_ el: AXUIElement, _ name: String, _ value: CFTypeRef) {
    var writable = DarwinBoolean(false)
    guard AXUIElementIsAttributeSettable(el,name as CFString,&writable) == .success, writable.boolValue else {
        fail("Native attribute is not settable: " + name)
    }
    let result = AXUIElementSetAttributeValue(el,name as CFString,value)
    guard result == .success else { fail("Native attribute write failed: \(name) \(result.rawValue)") }
}
let args = CommandLine.arguments
guard args.count >= 4 else { fail("usage: probe bundle-id app-path action [args]") }
let id=args[1], path=URL(fileURLWithPath:args[2]).resolvingSymlinksInPath().path, action=args[3]
guard id.range(of:"^com[.]sashai[.]wave82[.][0-9a-f]{32}$",options:.regularExpression) != nil,
      let bundle=Bundle(path:path), bundle.bundleIdentifier == id else { fail("Not the disposable Wave82 app") }
let apps=NSRunningApplication.runningApplications(withBundleIdentifier:id).filter{
    $0.bundleURL?.resolvingSymlinksInPath().path == path && !$0.isTerminated
}
if action == "locate" {
    out(apps.map{$0.processIdentifier})
    exit(0)
}
guard apps.count == 1, let app=apps.first else { fail("Expected exactly one disposable app process") }
let pid=app.processIdentifier
let ax=AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(ax,2.0)
func belongs(_ el: AXUIElement) -> Bool {
    var owner: pid_t = 0
    return AXUIElementGetPid(el,&owner) == .success && owner == pid
}
func diagnosticElement(_ el: AXUIElement) -> [String:Any] {
    var owner: pid_t = 0
    let result=AXUIElementGetPid(el,&owner)
    var row:[String:Any]=["pidStatus":result.rawValue,"ownerPid":owner,"role":string(el,kAXRoleAttribute) ?? "", "belongsToApp":belongs(el)]
    if let r=rect(el) {row["rect"]=r}
    return row
}
// Read-only and bounded: do not ask for Accessibility/Screen Recording,
// inspect other apps' contents or substitute their windows for this bundle.
if action == "diagnose" {
    let trusted=AXIsProcessTrusted()
    var row:[String:Any]=["pid":pid,"frontmostPid":NSWorkspace.shared.frontmostApplication.map{Int($0.processIdentifier) as Any} ?? NSNull(),
        "frontmost":NSWorkspace.shared.frontmostApplication?.processIdentifier == pid,
        "appActive":app.isActive,"appHidden":app.isHidden,"activationPolicy":app.activationPolicy.rawValue,
        "accessibilityTrusted":trusted,"screenCaptureAuthorized":CGPreflightScreenCaptureAccess()]
    if trusted {
        for (key,name) in [(kAXFocusedWindowAttribute,"focusedWindow"),(kAXFocusedUIElementAttribute,"focusedElement"),(kAXWindowsAttribute,"windows")] {
            var value:CFTypeRef?
            let status=AXUIElementCopyAttributeValue(ax,key as CFString,&value)
            row[name+"Status"]=status.rawValue
            if name=="windows" {
                row[name]=(value as? [AXUIElement] ?? []).prefix(40).map(diagnosticElement)
            } else if let el=element(value) {
                row[name]=diagnosticElement(el)
            }
        }
    }
    if CGPreflightScreenCaptureAccess(), let windows=CGWindowListCopyWindowInfo([.optionAll,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] {
        row["ownedCGWindows"]=windows.filter{($0[kCGWindowOwnerPID as String] as? Int32)==pid}.prefix(40).map{w in
            ["windowId":w[kCGWindowNumber as String] ?? NSNull(),"layer":w[kCGWindowLayer as String] ?? NSNull(),"bounds":w[kCGWindowBounds as String] ?? NSNull(),"onScreen":w[kCGWindowIsOnscreen as String] ?? NSNull()]
        }
    }
    out(row);exit(0)
}
if action == "quit" {
    guard app.terminate() else { fail("Graceful termination not accepted") }
    out(["pid":pid,"terminationRequested":true]);exit(0)
}
guard AXIsProcessTrusted() else { fail("Existing Accessibility authorization unavailable; no permission request") }
func window() -> AXUIElement {
    // Some remote GUI sessions return AXApplication for AXFocusedWindow
    // and AXWindows. Never walk that menu/application tree or gesture at it.
    if let w=element(attr(ax,kAXFocusedWindowAttribute)),belongs(w),string(w,kAXRoleAttribute)=="AXWindow",rect(w) != nil { return w }
    let ws=(attr(ax,kAXWindowsAttribute) as? [AXUIElement] ?? []).filter{
        belongs($0) && string($0,kAXRoleAttribute)=="AXWindow" && rect($0) != nil
    }
    guard ws.count == 1, let w=ws.first else { fail("No uniquely accessible native AXWindow with geometry") }
    return w
}
func front() {
    _ = app.activate(options: [])
    for _ in 0..<25 {
        if NSWorkspace.shared.frontmostApplication?.processIdentifier == pid { return }
        Thread.sleep(forTimeInterval:0.08)
    }
    fail("Disposable app is not frontmost")
}
func webNodes(_ w: AXUIElement) -> [AXUIElement] {
    let a=nodes(w)
    guard let area=a.first(where:{string($0,kAXRoleAttribute)=="AXWebArea"}) else { fail("WKWebView accessibility tree unavailable") }
    return nodes(area)
}
func find(_ w: AXUIElement,_ name:String) -> AXUIElement {
    let matches=webNodes(w).filter { labels($0).contains(name) && ["AXButton","AXLink","AXMenuItem","AXCheckBox"].contains(string($0,kAXRoleAttribute) ?? "") }
    guard matches.count == 1, let match=matches.first else { fail("Expected one actionable web element named \(name); found \(matches.count)") }
    return match
}
func number(_ i:Int) -> Double {
    guard args.count>i,let value=Double(args[i]),value.isFinite else { fail("Invalid coordinate") };return value
}
func within(_ w:AXUIElement,_ x:Double,_ y:Double) -> CGPoint {
    guard let p=point(w),let s=size(w),x>=0,y>=0,x<s.width,y<s.height else { fail("Gesture outside disposable window") }
    return CGPoint(x:p.x+x,y:p.y+y)
}
func mouse(_ kind:CGEventType,_ p:CGPoint,_ clicks:Int64=1) {
    guard let e=CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:p,mouseButton:.left) else { fail("Cannot construct mouse event") }
    e.setIntegerValueField(.mouseEventClickState,value:clicks)
    e.post(tap:.cghidEventTap)
}
func key(_ code:CGKeyCode,flags:CGEventFlags=[]) {
    for down in [true,false] {
        guard let e=CGEvent(keyboardEventSource:nil,virtualKey:code,keyDown:down) else { fail("Cannot construct key event") }
        e.flags=flags;e.postToPid(pid)
    }
}
if action == "activate" { front();out(["active":true]);exit(0) }
let w=window()
switch action {
case "snapshot":
    let a=webNodes(w)
    let selected=a.filter{["AXWebArea","AXButton","AXLink","AXTextField","AXTextArea","AXStaticText","AXHeading","AXMenuItem","AXCheckBox"].contains(string($0,kAXRoleAttribute) ?? "")}
    var row:[String:Any]=["pid":pid,"window":rect(w) ?? [:],"elements":selected.map(describe),
                         "minimized":(attr(w,kAXMinimizedAttribute) as? Bool) ?? false,
                         "frontmost":NSWorkspace.shared.frontmostApplication?.processIdentifier == pid]
    row["fullscreen"]=(attr(w,"AXFullScreen") as? Bool).map{$0 as Any} ?? NSNull()
    if let f=element(attr(ax,kAXFocusedUIElementAttribute)) { row["focused"]=describe(f) }
    if CGPreflightScreenCaptureAccess(), let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] {
        let own=windows.filter{($0[kCGWindowOwnerPID as String] as? Int32)==pid && ($0[kCGWindowLayer as String] as? Int)==0}
        if own.count==1,let wid=own.first?[kCGWindowNumber as String] as? Int { row["windowId"]=wid }
    }
    out(row)
case "press":
    guard args.count==5 else { fail("Missing label") }
    front()
    let el=find(w,args[4])
    guard (attr(el,kAXEnabledAttribute) as? Bool) != false else { fail("Control disabled") }
    guard AXUIElementPerformAction(el,kAXPressAction as CFString) == .success else { fail("AXPress failed for " + args[4]) }
    out(["pressed":args[4]])
case "restore-minimized":
    set(w,kAXMinimizedAttribute,kCFBooleanFalse);front();out(["restored":true])
case "resize":
    front()
    var s=CGSize(width:number(4),height:number(5))
    guard s.width>=900,s.height>=600,let v=AXValueCreate(.cgSize,&s) else { fail("Invalid native QA size") }
    set(w,kAXSizeAttribute,v);out(["requestedWidth":s.width,"requestedHeight":s.height])
case "fullscreen":
    front()
    guard args.count==5,["on","off"].contains(args[4]) else { fail("Invalid fullscreen action") }
    set(w,"AXFullScreen",args[4]=="on" ? kCFBooleanTrue:kCFBooleanFalse);out(["requested":args[4]])
case "drag":
    front()
    let a=within(w,number(4),number(5)), b=within(w,number(6),number(7))
    mouse(.mouseMoved,a);mouse(.leftMouseDown,a)
    for i in 1...14 { let t=Double(i)/14;mouse(.leftMouseDragged,CGPoint(x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t));Thread.sleep(forTimeInterval:0.025) }
    mouse(.leftMouseUp,b);out(["dragged":true])
case "click":
    front()
    let p=within(w,number(4),number(5)), n=Int(number(6))
    guard n==1||n==2 else { fail("Invalid click count") }
    for i in 1...n { mouse(.leftMouseDown,p,Int64(i));mouse(.leftMouseUp,p,Int64(i));Thread.sleep(forTimeInterval:0.055) }
    out(["clicked":n])
case "key":
    front()
    guard args.count==5 else { fail("Missing key") }
    switch args[4] {
    case "tab":key(48)
    case "enter":key(36)
    case "escape":key(53)
    case "select-all":key(0,flags:.maskCommand)
    case "backspace":key(51)
    default:fail("Unknown native QA key")
    }
    out(["key":args[4]])
case "type":
    front()
    guard args.count==5,args[4].count<=200 else { fail("Invalid synthetic text") }
    let chars=Array(args[4].utf16)
    for down in [true,false] {
        guard let e=CGEvent(keyboardEventSource:nil,virtualKey:0,keyDown:down) else { fail("Cannot construct text event") }
        chars.withUnsafeBufferPointer{buf in e.keyboardSetUnicodeString(stringLength:buf.count,unicodeString:buf.baseAddress)}
        e.postToPid(pid)
    }
    out(["typedCount":chars.count])
default: fail("Unknown action")
}
