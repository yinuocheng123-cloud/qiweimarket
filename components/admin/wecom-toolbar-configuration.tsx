"use client";

import { useState } from "react";
import type { WecomToolbarConfigurationItem } from "@/lib/wecom-toolbar-configuration";

type WecomConnectionStatus = {
  enterpriseName: string;
  connection: "local_not_connected" | "connected" | "authorization_required" | "permission_incomplete";
  corpId: string | null;
  memberCount: number | null;
  permissionStatus: string;
  lastSyncAt: string | null;
  canConnect: boolean;
  canManageFormalTransition?: boolean;
};

function connectionLabel(status: WecomConnectionStatus["connection"]) {
  if (status === "connected") return "已连接";
  if (status === "permission_incomplete") return "权限不完整";
  if (status === "authorization_required") return "待授权";
  return "本地验收未连接";
}

export function WecomConnectionOverview({ status, items }: { status: WecomConnectionStatus; items: WecomToolbarConfigurationItem[] }) {
  const local = status.connection === "local_not_connected";
  return <>
    {local ? <section className="admin-card admin-toolbar-note" aria-label="内部验收环境状态"><strong>当前为内部验收环境，未连接真实企业微信。</strong><p>正式企业完成企业微信授权后，连接状态和功能入口将自动同步。</p></section> : null}
    <section className="admin-toolbar-status" aria-label="企业微信连接状态">
      <div><span>连接状态</span><strong>{connectionLabel(status.connection)}</strong><small>{local ? "本地验收不要求真实企微" : "状态来自平台授权记录"}</small></div>
      <div><span>当前企业</span><strong>{status.enterpriseName}</strong><small>企业身份由当前登录会话确认</small></div>
      <div><span>CorpID</span><strong>{status.corpId || "尚未绑定"}</strong><small>仅当前企业授权管理员可见</small></div>
      <div><span>已绑定成员</span><strong>{status.memberCount === null ? "暂无绑定记录" : `${status.memberCount} 人`}</strong><small>成员沿用现有 OAuth 接入</small></div>
      <div><span>权限状态</span><strong>{status.permissionStatus}</strong><small>不展示 Secret、Token 或永久授权码</small></div>
      <div><span>最近授权或同步</span><strong>{status.lastSyncAt ? new Date(status.lastSyncAt).toLocaleString("zh-CN") : "暂无记录"}</strong><small>来自正式授权记录</small></div>
    </section>
    <WecomToolbarConfiguration items={items} />
    <section className="admin-card"><span className="admin-eyebrow">成员接入</span><h2>员工从企业微信直接进入</h2><p>系统核验当前企业和员工身份，员工仅能查看有权跟进的客户。新成员接入遵循现有应用授权范围。</p></section>
    <section className="admin-card"><h2>企业管理员自助连接</h2><p>{status.corpId ? "本企业已绑定企业微信，请查看下方开通检查；无需再次安装。" : "由本企业管理员扫码完成官方授权，系统将授权结果绑定到当前登录企业。"}</p>{status.canConnect && !status.corpId ? <a className="admin-button-link primary" href="/api/admin/wecom/connect">连接企业微信</a> : <p className="admin-muted">已安装企业沿用现有应用；会话权限由企业管理员在授权信息中确认。</p>}</section>
    {status.canManageFormalTransition && status.corpId ? <section className="admin-card">
      <h2>测试企业转正式授权</h2>
      <p>由当前企业的管理员完成腾讯正式授权。成功后保留原企业、成员绑定和业务数据，并结束历史测试授权保护。订单和使用期限以腾讯记录为准。</p>
      <a className="admin-button-link primary" href="/api/admin/wecom/connect?transition=formal" onClick={event => {
        if (!window.confirm(`为“${status.enterpriseName}”（${status.corpId}）发起正式授权？请由该企业管理员完成授权。`)) event.preventDefault();
      }}>发起正式授权</a>
    </section> : null}
  </>;
}

async function writeClipboard(value: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const field = document.createElement("textarea"); field.value = value; field.setAttribute("readonly", ""); field.style.position = "fixed"; field.style.opacity = "0"; document.body.appendChild(field); field.select();
  const copied = document.execCommand("copy"); field.remove(); if (!copied) throw new Error("CLIPBOARD_UNAVAILABLE");
}

// Both configuration pages share the same read-only, manually installed entry.
export function WecomToolbarConfiguration({ items }: { items: WecomToolbarConfigurationItem[] }) {
  const [notice, setNotice] = useState("");
  async function copy(value: string, message: string) { try { await writeClipboard(value); setNotice(message); } catch { setNotice("复制失败，请手动选择文字复制。"); } }
  const all = items.map(item => `${item.name} = ${item.url}`).join("\n");
  return <>
    <section className="admin-toolbar-status" aria-label="企微入口配置状态"><div><span>配置状态</span><strong>{items.length ? "统一入口已生成" : "统一入口未生成"}</strong></div><div><span>配置方式</span><strong>企业微信后台添加一次</strong></div><div><span>授权边界</span><strong>保持现有授权</strong></div></section>
    <div className="admin-toolbar-list" role="list">{items.map(item => <section className="admin-card admin-toolbar-item" role="listitem" key={item.path}>
      <div className="admin-toolbar-item-heading"><div><strong>{item.name}</strong>
        <p>企业微信后台只需添加一次。默认打开智能回复，进入后可切换参谋部、武器库和跟进记录，无需逐项填写四个 URL。</p>
      </div><button type="button" onClick={() => void copy(all, "已复制 MarketClaw 名称和完整 URL。")}>一键复制统一入口配置</button></div>
      <div className="admin-toolbar-field admin-toolbar-url-field"><span>入口地址</span><code>{item.url}</code></div>
    </section>)}</div>
    <p className="admin-copy-notice" role="status" aria-live="polite">{notice}</p><aside className="admin-toolbar-note"><strong>生成配置不代表企微已安装或已添加入口</strong><p>请在企业微信后台添加上述名称和地址。本页不会自动修改企业微信授权；原有入口仍可使用。</p></aside>
  </>;
}
