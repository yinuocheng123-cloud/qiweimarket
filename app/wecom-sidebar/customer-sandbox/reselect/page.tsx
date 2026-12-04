import { MyCustomers } from "@/components/customer-operations/my-customers";
import { requireWorkspacePageIdentity } from "@/lib/auth/workspace-page-identity";

export const dynamic = "force-dynamic";

// 固定重选页：登录校验通过后，只列出当前成员自己负责的客户供重新选择。
// 这里只读取 wecomOauth 这个防循环标志，不读取地址里的客户、业务包或 context；
// 不挂载销售工作台，因此不会加载企微 SDK、探测当前聊天或发起消息分析。
export default async function Page({ searchParams }: { searchParams?: Promise<{ wecomOauth?: string }> }) {
  const query = await searchParams;
  const identity = await requireWorkspacePageIdentity("/wecom-sidebar/customer-sandbox/reselect", query?.wecomOauth === "1");
  return <main className="shell">
    <section className="hero compact-hero">
      <p className="eyebrow">客户沙盘 · {identity.enterpriseName}</p>
      <h1>登录已恢复，请重新选择客户</h1>
      <p>下面只列出由你负责的客户，选择后打开该客户的沙盘。</p>
    </section>
    <MyCustomers reselect />
  </main>;
}
