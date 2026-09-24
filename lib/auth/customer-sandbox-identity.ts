import { AuthenticationRequiredError, requireApplicationIdentity } from "@/lib/auth-mode";
import { redirect } from "next/navigation";

export async function requireCustomerSandboxIdentity() {
  try {
    return await requireApplicationIdentity();
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      redirect("/login?redirect=%2Fwecom-sidebar%2Fcustomer-sandbox");
    }
    throw error;
  }
}
