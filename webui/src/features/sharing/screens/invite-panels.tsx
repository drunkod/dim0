import { useCopy } from "@/i18n"
import { Button } from "@/components/ui/button"
import type { ShareRole } from "../api"


export function Status({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <div className="h-2 w-2 animate-pulse rounded-full bg-primary" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  )
}


export function SignInPanel({ onGoSignIn, role, signup, communityPage }: {
  onGoSignIn: () => void
  role?: ShareRole
  signup?: { href: string; remember: () => void }
  communityPage?: boolean
}) {
  const { t } = useCopy()
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-lg font-semibold">{communityPage ? t("Community page invitation") : signup ? t("You've been invited to a board") : "You've been invited to a board"}</h1>
      <p className="text-sm text-muted-foreground">
        {signup ? t("Sign in or create an account to review this invitation.") : "Sign in to your Dim0 account to accept this invitation."}
      </p>
      {role && <p className="text-sm text-muted-foreground">
        {role === "member" ? "This link grants permission to view and edit the board." :
          "This link grants view-only access to the board."}
      </p>}
      <Button onClick={onGoSignIn} className="mt-2">
        {signup ? t("Sign in") : "Sign in"}
      </Button>
      {signup && <Button asChild variant="outline">
        <a href={signup.href} onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
            event.preventDefault()
            return
          }
          signup.remember()
        }}>{t("Create account")}</a>
      </Button>}
    </div>
  )
}


export function ReadyPanel({ role, onOpen, communityPage, localize = false }: { role?: ShareRole; onOpen: () => void; communityPage?: boolean; localize?: boolean }) {
  const { t } = useCopy()
  const copy = (text: string) => localize ? t(text) : text
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-lg font-semibold">{communityPage ? t("Community page invitation") : copy("You've been invited")}</h1>
      <p className="text-sm text-muted-foreground">
        {role === undefined ? copy("Review this invitation before joining.") : role === "member"
          ? copy("You'll be able to view and edit this board.")
          : copy("You'll have view-only access to this board.")}
      </p>
      <p className="text-xs text-muted-foreground">{copy("By accepting, you join as your current signed-in Dim0 account. A forwarded link is not proof of your identity to the inviter.")}</p>
      <Button onClick={onOpen} className="mt-2">
        {copy("Accept invitation")}
      </Button>
    </div>
  )
}


export function ErrorPanel({ message, onGoHome, localize = false }: { message: string; onGoHome: () => void; localize?: boolean }) {
  const { t } = useCopy()
  const copy = (text: string) => localize ? t(text) : text
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-lg font-semibold">{copy("This invitation isn't usable")}</h1>
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button variant="secondary" onClick={onGoHome} className="mt-2">
        {copy("Back home")}
      </Button>
    </div>
  )
}
