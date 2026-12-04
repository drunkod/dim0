import {useNavigate,useRouterState} from "@tanstack/react-router"
import {SidebarMenuButton,SidebarMenuItem,useSidebar} from "@/components/ui/sidebar"
import {DashboardIcon} from "@/components/icons"
import {useCopy} from "@/i18n"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"
import {useJazzTopicScope} from "../api/jazz-topic-context"
import {useJazzListSubscriptions} from "../api/jazz-subscriptions"

export function JazzSubscriptionNavigation({signedIn}:{signedIn:boolean}){
  const {t}=useCopy(),navigate=useNavigate(),{setOpenMobile}=useSidebar()
  const pathname=useRouterState({select:state=>state.location.pathname})
  const scope=useJazzTopicScope()
  if(!signedIn)return null
  return <>
    <SidebarMenuItem><SidebarMenuButton onClick={()=>{setOpenMobile(false);void navigate({to:"/subscriptions"})}} isActive={pathname==="/subscriptions"||pathname.startsWith("/subscriptions/")}>
      <DashboardIcon className="shrink-0 size-4 text-sidebar-icon-3" strokeWidth={2}/><span>{t("Newsfeed")}</span>
    </SidebarMenuButton></SidebarMenuItem>
    {scope.identity&&<TopicLinks key={JSON.stringify([scope.identity.id,scope.identity.accountId])} identity={scope.identity}/>}
  </>
}
function TopicLinks({identity}:{identity:JazzIdentity}){
  const navigate=useNavigate(),{setOpenMobile}=useSidebar(),pathname=useRouterState({select:state=>state.location.pathname})
  const list=useJazzListSubscriptions(identity)
  if(list.isError)return null
  return <>{(list.data??[]).map(row=><SidebarMenuItem key={row.id}><SidebarMenuButton className="pl-8" isActive={pathname==="/subscriptions/"+row.id} onClick={()=>{setOpenMobile(false);void navigate({to:"/subscriptions/$id",params:{id:row.id}})}}>
    <span className="truncate">{row.label.markdown}</span>
  </SidebarMenuButton></SidebarMenuItem>)}</>
}
