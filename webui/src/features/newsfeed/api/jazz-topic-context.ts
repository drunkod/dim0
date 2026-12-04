import {createContext,useContext} from "react"
import type {JazzIdentity} from "@/features/board/jazz/jazz-auth-client"

export type TopicScope={identity:JazzIdentity|null;status:"checking"|"ready"|"signed-out"|"unavailable"}
export const checking:TopicScope={identity:null,status:"checking"}
export const TopicScopeContext=createContext<TopicScope>(checking)
export const useJazzTopicScope=()=>useContext(TopicScopeContext)
