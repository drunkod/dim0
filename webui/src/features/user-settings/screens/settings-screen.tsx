import { useCopy } from "@/i18n"
import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "@tanstack/react-router"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getBillingSummary, type BillingSummary } from "@/features/user-settings/api/billing"
import { TierBadge } from "@/features/user-settings/components/tier-badge"
import { JazzAccountProfile } from "@/features/user-settings/components/jazz-account-profile"
import { useAppStore } from "@/store"
import {useJazzBilling} from "../api/jazz-billing-context"


export function SettingsScreen() {
  const { t } = useCopy()
  const navigate = useNavigate()
  const userEmail = useAppStore(s => s.userEmail)
  const legacyPlan = useAppStore(s => s.userPlan)
  const legacyBillingActive = useAppStore(s => s.billingActive)
  const passkeyJazz = import.meta.env.VITE_DIM0_JAZZ_CANVAS === "1"
  const jazz = useJazzBilling()
  const [legacySummary, setBillingSummary] = useState<BillingSummary | null>(null)
  const billingSummary=passkeyJazz?jazz.summary:legacySummary
  const userPlan=passkeyJazz?jazz.summary?.plan??"free":legacyPlan
  const billingActive=passkeyJazz?jazz.summary?.billing_enabled===true:legacyBillingActive

  useEffect(() => {
    if (!legacyBillingActive || passkeyJazz) return

    void (async () => {
      try {
        const summary = await getBillingSummary()
        setBillingSummary(summary)
      } catch {
        setBillingSummary(null)
      }
    })()
  }, [legacyBillingActive, passkeyJazz])

  const expiresAtLabel = useMemo(() => {
    if (!billingSummary?.cancel_at_period_end) return null
    if (!billingSummary.current_period_end) return t("Expires at period end")
    return t(billingSummary.status==="canceled"?"Expired on {{date}}":"Expires on {{date}}",{date:new Date(billingSummary.current_period_end).toLocaleDateString()})
  }, [billingSummary,t])

  return (
    <div className="absolute inset-0 overflow-y-auto scrollbar-thin">
      <div className="mx-auto w-full max-w-4xl px-6 py-24 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>{t("Profile")}</CardTitle>
            <CardDescription>{passkeyJazz ? t("Passkey account and preferences") : "Basic account details"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {passkeyJazz ? <JazzAccountProfile /> : (
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-muted-foreground">Email</span>
                <span className="text-sm font-medium">{userEmail}</span>
              </div>
            )}
            {billingActive ? (
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-muted-foreground">{t("Current plan")}</span>
                <div className="flex items-center gap-2">
                  <TierBadge plan={userPlan} active={billingActive} />
                  {expiresAtLabel ? (
                    <Badge variant="outline" className="font-mono font-medium tracking-wide">
                      {expiresAtLabel}
                    </Badge>
                  ) : null}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {billingActive ? (
          <Card className="border-secondary-foreground/60 bg-gradient-to-br from-secondary-foreground/20 via-secondary-foreground/10 to-card">
            <CardHeader>
              <CardTitle>{t("Billing")}</CardTitle>
              <CardDescription>{t("Manage subscription and usage limits")}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button onClick={() => navigate({ to: "/settings/billing" })}>
                {t("Open billing")}
              </Button>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  )
}
