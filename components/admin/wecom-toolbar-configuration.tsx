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
};

function connectionLabel(status: WecomConnectionStatus["connection"]) {
  if (status === "connected") return "已连接";
  if (status === "permission_incomplete") return "权限不完整";
  if (status === "authorization_required") return "待授权";
  return "本地验收未连接";
}

export function WecomConnectionOverview({ status, items }: { status: WecomConnectionStatus; items: WecomToolbarConfigurationItem[] }) {
  const [notice, setNotice] = useState("");
  const local = status.connection === "local_not_connected";
  const connected = status.connection === "connected";
  async function copyUrl(item: WecomToolbarConfigurationItem) {
    try {
      await writeClipboard(item.url);
      setNotice("复制成功");
    } catch {
      setNotice("复制失败，请手动选择文字复制。");
    }
  }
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
    <section className="admin-card admin-toolbar-summary" aria-labelledby="wecom-feature-title"><div><span className="admin-eyebrow">功能入口</span><h2 id="wecom-feature-title">企业微信聊天工具栏</h2><p>复制对应链接，粘贴到企业微信聊天工具栏配置中。</p></div></section>
    <div className="admin-toolbar-list" role="list">{items.map(item => <section className="admin-card admin-toolbar-item" role="listitem" key={item.path}>
      <div className="admin-toolbar-item-heading"><div><span className="admin-badge">{connected ? "已启用" : "待授权"}</span><strong>{item.name}</strong></div></div>
      <div className="admin-toolbar-field admin-toolbar-url-field"><span>正式链接</span><code>{item.url}</code><button type="button" aria-label={`复制${item.name}链接`} onClick={() => void copyUrl(item)}>复制链接</button></div>
    </section>)}</div>
    <p className="admin-copy-notice" role="status" aria-live="polite">{notice}</p>
    <section className="admin-card"><span className="admin-eyebrow">成员接入</span><h2>继续使用现有 OAuth 员工接入</h2><p>本轮只绑定企业身份，不按姓名或邮箱猜测员工，不修改已有管理员角色；全量通讯录和自定义角色同步不在本轮范围。</p></section>
    <section className="admin-card"><h2>连接已有企业</h2><ol><li>平台管理员先从平台总后台进入目标企业。</li><li>点击“连接企业微信”，由服务端锁定当前 tenant。</li><li>扫码授权后，系统只接受企微正式返回的 CorpID。</li></ol>{status.canConnect ? <a className="admin-button-link primary" href="/api/admin/wecom/connect">连接企业微信</a> : <p className="admin-muted">请由平台管理员进入本企业后发起连接；企业管理员可在本页查看结果。</p>}</section>
  </>;
}

async function writeClipboard(value: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const field = document.createElement("textarea"); field.value = value; field.setAttribute("readonly", ""); field.style.position = "fixed"; field.style.opacity = "0"; document.body.appendChild(field); field.select();
  const copied = document.execCommand("copy"); field.remove(); if (!copied) throw new Error("CLIPBOARD_UNAVAILABLE");
}

// Platform administrators retain the existing read-only configuration helper.
// It is intentionally not used by the enterprise connection page above.
export function WecomToolbarConfiguration({ items }: { items: WecomToolbarConfigurationItem[] }) {
  const [notice, setNotice] = useState("");
  async function copy(value: string, message: string) { try { await writeClipboard(value); setNotice(message); } catch { setNotice("复制失败，请手动选择文字复制。"); } }
  const all = items.map(item => `${item.name} = ${item.url}`).join("\n");
  return <>
    <section className="admin-toolbar-status" aria-label="企微入口配置状态"><div><span>配置清单</span><strong>{items.length} 个入口已生成</strong></div><div><span>配置方式</span><strong>平台管理员手工配置</strong></div><div><span>授权边界</span><strong>保持现有授权</strong></div></section>
    <section className="admin-card"><h2>聊天工具栏入口</h2><button className="primary" type="button" onClick={() => void copy(all, `已复制全部 ${items.length} 项配置。`)}>复制全部配置</button></section>
    <div className="admin-toolbar-list" role="list">{items.map(item => <section className="admin-card admin-toolbar-item" role="listitem" key={item.path}><strong>{item.name}</strong><code>{item.url}</code><div className="member-actions"><button type="button" onClick={() => void copy(item.name, `已复制名称“${item.name}”。`)}>复制名称</button><button type="button" onClick={() => void copy(item.url, `已复制“${item.name}”的 URL。`)}>复制 URL</button></div></section>)}</div>
    <p role="status">{notice}</p><aside className="admin-toolbar-note"><strong>MarketClaw 固有入口会保留</strong><p>本页不会自动修改企业微信授权。</p></aside>
  </>;
}
