import { useCopy } from "@/i18n"
import type { ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"


/** Shared Dim0 account surface for each configured authentication method. */
export function AccountCard({ mode, children, invitation, communityInvitation }: { mode: "signin" | "signup" | "invite"; invitation?: boolean; communityInvitation?: boolean; children: ReactNode }) {
  const { t } = useCopy()
  return (
    <div className="w-full max-w-md mx-auto">
      <Card className="bg-card text-card-foreground border border-border shadow-xl">
        {mode !== "invite" && <CardHeader className="text-center">
          <CardTitle role="heading" aria-level={1} className={mode === "signin" ? "text-2xl flex flex-col items-center justify-center gap-2" : "text-2xl"}>
            {mode === "signin" ? <>
              <img src="/dim0.svg" alt="" className="h-12 w-12 aspect-square object-contain" />
              <span className="text-muted-foreground">{t("Welcome back!")}</span>
            </> : t("Create your account")}
          </CardTitle>
          {communityInvitation && <p className="text-sm font-medium">{t("Community page invitation")}</p>}
          <CardDescription className="text-muted-foreground">
            {invitation ? (mode === "signin" ? t("Sign in, then review and accept the invitation.") : t("Create your account, then review and accept the invitation.")) : mode === "signin" ? t("Sign in to continue to your workspace") : t("Start organizing your chats and boards")}
          </CardDescription>
        </CardHeader>}
        <CardContent className={mode === "invite" ? "pt-6" : undefined}>{children}</CardContent>
      </Card>
    </div>
  )
}
