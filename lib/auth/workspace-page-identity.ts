import { AuthenticationRequiredError, requireApplicationIdentity, requirePlatformAdminIdentity, requirePlatformImpersonationIdentity } from "@/lib/auth-mode";
import { redirect } from "next/navigation";

// Page navigation only: API callers continue to reject a non-enterprise identity.
// Reuses PR60's narrow authentication-error handling, without importing that branch.
export async function requireWorkspacePageIdentity(returnTo: "/" | `/wecom-sidebar/${string}`) {
  try {
    return await requireApplicationIdentity();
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
    redirect(`/login?redirect=${encodeURIComponent(returnTo)}`);
  }
  redirect("/platform");
}
