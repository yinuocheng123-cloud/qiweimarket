import "../admin/admin.css";
import { AuthenticationRequiredError, requirePlatformAdminIdentity } from "@/lib/auth-mode";
import { redirect } from "next/navigation";

export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  try {
    await requirePlatformAdminIdentity();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) redirect("/login?redirect=%2Fplatform");
    throw error;
  }
  return children;
}
