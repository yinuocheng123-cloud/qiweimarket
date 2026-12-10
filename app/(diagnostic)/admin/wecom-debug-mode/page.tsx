import { redirect } from "next/navigation";
import { requirePlatformAdminIdentity } from "@/lib/auth-mode";
import { WecomDebugModeCheck } from "@/components/admin/wecom-debug-mode-check";

export const dynamic = "force-dynamic";

export default async function WecomDebugModePage() {
  try { await requirePlatformAdminIdentity(); }
  catch { redirect("/login?redirect=%2Fadmin%2Fwecom-debug-mode"); }
  return <main style={{ maxWidth: 720, margin: "48px auto", padding: 24 }}>
    <h1>腾讯专区调试状态</h1>
    <p>仅查询已核实试点程序的当前状态，不开启或关闭调试模式。</p>
    <WecomDebugModeCheck />
  </main>;
}
