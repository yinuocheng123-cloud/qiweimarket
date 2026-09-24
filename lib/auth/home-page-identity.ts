import { AuthenticationRequiredError, requireApplicationIdentity } from "@/lib/auth-mode";
import { redirect } from "next/navigation";

export async function requireHomePageIdentity() {
  try {
    return await requireApplicationIdentity();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      redirect("/login?redirect=%2F");
    }
    throw error;
  }
}
