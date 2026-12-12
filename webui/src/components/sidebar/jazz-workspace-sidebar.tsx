import { useEffect, useRef, useState } from "react"
import { useNavigate, useRouterState } from "@tanstack/react-router"
import { Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"
import { currentJazzIdentity, type JazzIdentity } from "@/features/board/jazz/jazz-auth-client"
import { listJazzDirectory, type JazzDirectoryBoard } from "@/features/board/jazz/jazz-board-directory"
import { useLocalBoards } from "@/features/board/local/use-local-boards"
import { JazzSubscriptionNavigation } from "@/features/newsfeed/components/jazz-subscription-navigation"
import { JazzLogoutButton } from "@/features/signin/components/jazz-logout-button"
import { ModeToggle } from "@/components/mode-toggle"
import { useCopy } from "@/i18n"
import { CloseIcon, CloudCheckIcon, DeleteIcon, InstallAppIcon, MonitorIcon, UserProfileIcon } from "@/components/icons"
import { SidebarMenuAction } from "@/components/ui/sidebar"
import { ConfirmDeleteBoardAlert } from "./confirm-delete-board"
import { deleteJazzBoard } from "@/features/board/jazz/jazz-board-deletion-api"
import { isTauri } from "@/platform"
import { jazzWorkspaceNavigation } from "@/routes/jazz-workspace-navigation"


/** Original sidebar primitives, with a Jazz-authorized directory instead of legacy token hooks. */
export function JazzWorkspaceSidebar() {
  const { t } = useCopy()
  const navigate = useNavigate()
  const pathname = useRouterState({select: state => state.location.pathname})
  const navigation = jazzWorkspaceNavigation(pathname, isTauri())
  const { setOpenMobile, setOpen, isMobile, open, openMobile } = useSidebar()
  const local = useLocalBoards()
  const [session,setSession] = useState<JazzIdentity | null>(null)
  const [sessionStatus,setSessionStatus] = useState<"checking" | "signed-in" | "signed-out" | "unavailable">("checking")
  const [boards,setBoards] = useState<JazzDirectoryBoard[]>([])
  const [unavailable,setUnavailable] = useState(false)
  const [deleteTarget,setDeleteTarget] = useState<JazzDirectoryBoard | null>(null)
  const [deleteError,setDeleteError] = useState<string | null>(null)
  const [deleting,setDeleting] = useState(false)
  type PendingDelete={boardId:string;accountId:string;subjectId:string;requestId:string;title:string}
  const [pendingDelete,setPendingDelete]=useState<PendingDelete|null>(null)
  const deleteBusy=useRef(false)
  const identityId=session?.id??null
  const identityAccount=session?.accountId??null
  const deleteKey=identityAccount?"dim0:jazz-board-delete:"+identityAccount:null
  useEffect(()=>{
    try{
      const raw=deleteKey?localStorage.getItem(deleteKey):null
      const pending=raw?JSON.parse(raw) as PendingDelete:null
      setPendingDelete(pending?.accountId===identityAccount&&pending.subjectId===identityId?pending:null)
    }catch{setPendingDelete(null)}
  },[deleteKey,identityId,identityAccount])
  useEffect(() => {
    let alive = true
    let generation = 0
    const refresh = async () => {
      const current = ++generation
      try {
        const identity = await currentJazzIdentity()
        if (!alive || current !== generation) return
        setSession(identity)
        setSessionStatus(identity ? "signed-in" : "signed-out")
        if (!identity) {
          setBoards([])
          setUnavailable(false)
          return
        }
        setBoards([])
        setUnavailable(false)
        try {
          const entries = await listJazzDirectory()
          if (!alive || current !== generation) return
          setBoards(entries)
          setUnavailable(false)
        } catch {
          if (!alive || current !== generation) return
          setBoards([])
          setUnavailable(true)
        }
      } catch {
        if (alive && current === generation) { setSession(null); setBoards([]); setSessionStatus("unavailable"); setUnavailable(false) }
      }
    }
    void refresh()
    const visible = () => { if (document.visibilityState === "visible") void refresh() }
    document.addEventListener("visibilitychange",visible)
    window.addEventListener("focus",visible)
    window.addEventListener("sashai:jazz-board-title-changed",visible)
    // Membership and session state can change while the sidebar stays mounted.
    const poll = setInterval(visible,10000)
    return () => { alive=false; clearInterval(poll); document.removeEventListener("visibilitychange",visible); window.removeEventListener("focus",visible); window.removeEventListener("sashai:jazz-board-title-changed",visible) }
  }, [pathname])
  const close = () => { if (isMobile) setOpenMobile(false); else setOpen(false) }
  const goBoards = () => {
    setOpenMobile(false)
    if (sessionStatus === "signed-in" || (sessionStatus === "checking" && (pathname === "/boards" || pathname.startsWith("/boards/")))) {
      void navigate({to:"/boards"})
    } else {
      void navigate({to:"/local"})
    }
  }
  const goLocal = (id: string) => { setOpenMobile(false); void navigate({to:"/local/$boardId",params:{boardId:id}}) }
  const goJazz = (id: string) => { setOpenMobile(false); void navigate({to:"/boards/$id",params:{id}}) }
  const confirmDelete = async (retry=false) => {
    if(!identityId||!identityAccount||!deleteKey||deleteBusy.current)return
    if(retry?!pendingDelete:(!deleteTarget||pendingDelete))return
    const frozen:PendingDelete=retry?pendingDelete!:{
      boardId:deleteTarget!.board_id,accountId:identityAccount,subjectId:identityId,
      requestId:crypto.randomUUID(),title:deleteTarget!.title,
    }
    deleteBusy.current=true;setDeleting(true);setDeleteError(null)
    try{
      const before=await currentJazzIdentity()
      if(before?.id!==frozen.subjectId||before.accountId!==frozen.accountId)throw new Error("Account changed")
      // Persist BEFORE sending; the same operation can be checked after reload
      // even if the successful deletion removed its sidebar row.
      const raw=localStorage.getItem(deleteKey)
      if(raw){
        const previous=JSON.parse(raw) as PendingDelete
        if(previous.requestId!==frozen.requestId)throw new Error("Another deletion is pending")
      }
      localStorage.setItem(deleteKey,JSON.stringify(frozen))
      setPendingDelete(frozen);setDeleteTarget(null)
      await deleteJazzBoard(frozen.boardId,frozen.requestId)
      const current=await currentJazzIdentity()
      if(current?.id!==frozen.subjectId||current.accountId!==frozen.accountId)throw new Error("Account changed")
      localStorage.removeItem(deleteKey)
      setPendingDelete(null);setBoards(rows=>rows.filter(board=>board.board_id!==frozen.boardId))
      window.dispatchEvent(new CustomEvent("sashai:jazz-board-title-changed",{detail:{boardId:frozen.boardId}}))
      if(location.pathname==="/boards/"+frozen.boardId||location.pathname.startsWith("/boards/"+frozen.boardId+"/"))
        void navigate({to:"/boards"})
    }catch{setDeleteTarget(null);setDeleteError(t("Could not delete board. Retry to safely check the same request."))}
    finally{deleteBusy.current=false;setDeleting(false)}
  }

  return <Sidebar variant="sidebar" collapsible="offcanvas">
    {(isMobile ? openMobile : open) && <SidebarContent className="h-full overflow-hidden [.tauri:not(.tauri-fullscreen)_&]:pt-11">
      <SidebarGroup className="shrink-0">
        <div className="flex items-center gap-2">
          <SidebarMenuButton onClick={goBoards} className="h-auto py-2 flex-1">
            <img src="/dim0.svg" alt="" className="h-7 w-7 shrink-0" /><span className="font-medium">SashAI</span>
          </SidebarMenuButton>
          <button type="button" onClick={close} className="p-2 rounded hover:bg-accent" aria-label={t("Close sidebar")}><CloseIcon className="size-4" /></button>
        </div>
      </SidebarGroup>
      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin">
        <SidebarGroup>
          <SidebarGroupLabel>{t("Workspace")}</SidebarGroupLabel>
          <SidebarGroupContent><SidebarMenu>
            <SidebarMenuItem><SidebarMenuButton onClick={goBoards} isActive={pathname==="/boards"}>{t("Boards")}</SidebarMenuButton></SidebarMenuItem>
            {session && <SidebarMenuItem><SidebarMenuButton onClick={() => {setOpenMobile(false); void navigate({to:"/chats"})}} isActive={pathname==="/chats" || pathname.startsWith("/chats/")}>{t("New chat")}</SidebarMenuButton></SidebarMenuItem>}
            <JazzSubscriptionNavigation signedIn={!!session}/>
            <SidebarMenuItem><SidebarMenuButton onClick={() => { setOpenMobile(false); void navigate({to:"/local"}) }} isActive={pathname==="/local" || pathname==="/local/"}>{t("Local boards")}</SidebarMenuButton></SidebarMenuItem>
            {navigation.showInstall && <SidebarMenuItem><SidebarMenuButton onClick={() => { setOpenMobile(false); void navigate({to:"/install"}) }} isActive={navigation.installActive}><InstallAppIcon />{t("Install app")}</SidebarMenuButton></SidebarMenuItem>}
            {session && <SidebarMenuItem><SidebarMenuButton onClick={() => { setOpenMobile(false); void navigate({to:"/settings"}) }} isActive={navigation.settingsActive}>
              <UserProfileIcon />{t("Settings")}
            </SidebarMenuButton></SidebarMenuItem>}
          </SidebarMenu></SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>{t("Synced")}</SidebarGroupLabel>
          <SidebarGroupContent><SidebarMenu>
            {boards.filter(board => !local.boards.some(localBoard => localBoard.kind === "local-only" && localBoard.id === board.board_id)).map(board => <SidebarMenuItem key={board.board_id}><SidebarMenuButton onClick={() => goJazz(board.board_id)}
              isActive={pathname==="/boards/"+board.board_id || pathname.startsWith("/boards/"+board.board_id+"/")}>
              <CloudCheckIcon /><span className="truncate">{board.title}</span>
            </SidebarMenuButton>
              {board.role === "owner" && <SidebarMenuAction showOnHover type="button"
                aria-label={t("Delete board") + ": " + board.title} title={t("Delete board")}
                disabled={deleting||Boolean(pendingDelete)} onClick={event => { event.stopPropagation(); setDeleteTarget(board); setDeleteError(null) }}>
                <DeleteIcon className="size-4" />
              </SidebarMenuAction>}
            </SidebarMenuItem>)}
            {pendingDelete && <button type="button" disabled={deleting} className="px-2 text-sm text-left underline" onClick={()=>void confirmDelete(true)}>{t("Retry deletion")}: {pendingDelete.title}</button>}
            {deleteError && <p role="alert" className="px-2 text-xs text-destructive">{deleteError}</p>}
            {sessionStatus === "unavailable" && <p className="px-2 text-xs text-muted-foreground">{t(pathname.startsWith("/local/") || pathname === "/local" || pathname === "/" ? "Account connection unavailable. Local boards still work." : "Cannot load your Jazz boards")}</p>}
            {unavailable && <p className="px-2 text-xs text-muted-foreground">{t("Cannot load your Jazz boards")}</p>}
          </SidebarMenu></SidebarGroupContent>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>{t("On this device")}</SidebarGroupLabel>
          <SidebarGroupContent><SidebarMenu>
            {local.boards.filter(board=>board.kind==="local-only").map(board=><SidebarMenuItem key={board.id}>
              <SidebarMenuButton onClick={()=>goLocal(board.id)} isActive={pathname==="/local/"+board.id || pathname.startsWith("/local/"+board.id+"/")}><MonitorIcon /><span className="truncate">{board.title}</span></SidebarMenuButton>
            </SidebarMenuItem>)}
          </SidebarMenu></SidebarGroupContent>
        </SidebarGroup>
      </div>
      <SidebarGroup className="shrink-0 border-t border-border">
        {session && <><p className="px-2 truncate text-xs text-muted-foreground">{session.name}</p><JazzLogoutButton /></>}
        {sessionStatus === "signed-out" && <SidebarMenuButton onClick={() => { setOpenMobile(false); void navigate({to:"/signin"}) }}>{t("Sign in to sync and share")}</SidebarMenuButton>}
        <ModeToggle />
      </SidebarGroup>
      <ConfirmDeleteBoardAlert
        open={deleteTarget !== null}
        onOpenChange={open => { if (!open && !deleteBusy.current) { setDeleteTarget(null); setDeleteError(null) } }}
        onConfirm={() => { void confirmDelete() }}
        title={t("Delete this board?")}
        description={t("Delete this board for everyone? Shared access and its contents will be removed. This action cannot be undone.")}
      />
    </SidebarContent>}
  </Sidebar>
}
