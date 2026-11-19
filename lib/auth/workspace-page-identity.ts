import { AuthenticationRequiredError, requireApplicationIdentity, requirePlatformAdminIdentity, requirePlatformImpersonationIdentity } from "@/lib/auth-mode";
import { redirect } from "next/navigation";
import { wecomOAuthEntryPath, wecomOAuthTargetForDestination } from "@/lib/wecom/oauth-entry";
import { logWecomOAuth } from "@/lib/wecom/oauth-observability";

// Page navigation only: API callers continue to reject a non-enterprise identity.
// Reuses PR60's narrow authentication-error handling, without importing that branch.
export async function requireWorkspacePageIdentity(returnTo: "/" | "/knowledge/champion" | "/knowledge/champion/training" | `/wecom-sidebar/${string}`, oauthReturn = false) {
  const wecomTarget = wecomOAuthTargetForDestination(returnTo);
  try {
    const identity = await requireApplicationIdentity();
    if (wecomTarget) logWecomOAuth("WECOM_PAGE_IDENTITY_ACCEPTED", { target: wecomTarget, oauthReturn, role: identity.role });
    return identity;
  } catch (error) {
    if (!(error instanceof AuthenticationRequiredError)) throw error;
  }
  try {
    await requirePlatformImpersonationIdentity();
    redirect("/admin");
  } catch (error) {
    if (!(error instanceof AuthenticationRequiredError)) throw error;
  }
  try {
    // Validate the platform account, not merely the signed subject, before routing.
    await requirePlatformAdminIdentity();
  } catch (error) {
    if (!(error instanceof AuthenticationRequiredError)) throw error;
    if (wecomTarget) {
      logWecomOAuth("WECOM_PAGE_IDENTITY_REJECTED", { target: wecomTarget, oauthReturn, next: oauthReturn ? "status" : "oauth" });
      // The query flag is only a loop guard, never proof of identity.
      // Reuse the unchanged provider/state/member checks to recover an old session.
      redirect(oauthReturn ? "/wecom/status?code=SESSION_IDENTITY_REJECTED" : wecomOAuthEntryPath(wecomTarget));
    }
    redirect(`/login?redirect=${encodeURIComponent(returnTo)}`);
  }
  redirect("/platform");
}
