import { useEffect, useState } from "react"
import { useRouterState } from "@tanstack/react-router"


/** Each route, including Back from the page cache, must start its own session check. */
export function usePasskeyVisit() {
  const href = useRouterState({ select: state => state.location.href })
  const [visit, setVisit] = useState(0)
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setVisit(value => value + 1)
    }
    window.addEventListener("pageshow", restore)
    return () => window.removeEventListener("pageshow", restore)
  }, [])
  return { href, key: visit + ":" + href }
}


/** Page suspension need not unmount React. Retire that page's requests in either case. */
export function bindPasskeyVisit(owner: AbortController) {
  const cancel = () => owner.abort()
  window.addEventListener("pagehide", cancel)
  return () => {
    window.removeEventListener("pagehide", cancel)
    cancel()
  }
}
