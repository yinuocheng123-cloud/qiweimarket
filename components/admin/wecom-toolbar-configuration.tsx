"use client";

import { useState } from "react";
import type { WecomToolbarConfigurationItem } from "@/lib/wecom-toolbar-configuration";

async function writeClipboard(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  if (!copied) throw new Error("CLIPBOARD_UNAVAILABLE");
}

export function WecomToolbarConfiguration({ items }: { items: WecomToolbarConfigurationItem[] }) {
  const [notice, setNotice] = useState("");

  async function copy(value: string, successMessage: string) {
    try {
      await writeClipboard(value);
      setNotice(successMessage);
    } catch {
      setNotice("复制失败，请选中文字后手动复制。");
    }
  }

  const allConfiguration = items.map(item => `${item.name} = ${item.url}`).join("\n");

  return <>
    <section className="admin-card admin-toolbar-summary" aria-labelledby="toolbar-config-title">
      <div>
        <h2 id="toolbar-config-title">四个应用页面</h2>
        <p>地址根据当前应用环境自动生成，可直接复制到企业微信后台。</p>
      </div>
      <button className="primary admin-copy-all" type="button" onClick={() => void copy(allConfiguration, "已复制全部四项配置。")}>复制全部配置</button>
    </section>

    <div className="admin-toolbar-list" role="list" aria-label="企业微信聊天工具栏页面配置">
      {items.map(item => <section className="admin-card admin-toolbar-item" role="listitem" key={item.path}>
        <div className="admin-toolbar-field">
          <span>页面名称</span>
          <strong>{item.name}</strong>
          <button type="button" onClick={() => void copy(item.name, `已复制名称“${item.name}”。`)}>复制名称</button>
        </div>
        <div className="admin-toolbar-field admin-toolbar-url-field">
          <span>完整 URL</span>
          <code>{item.url}</code>
          <button type="button" onClick={() => void copy(item.url, `已复制“${item.name}”的 URL。`)}>复制 URL</button>
        </div>
      </section>)}
    </div>

    <p className="admin-copy-notice" role="status" aria-live="polite">{notice}</p>

    <section className="admin-card admin-toolbar-instructions" aria-labelledby="toolbar-instructions-title">
      <h2 id="toolbar-instructions-title">三步完成配置</h2>
      <ol>
        <li><strong>进入客户联系</strong><span>登录企业微信管理后台，打开“客户联系”。</span></li>
        <li><strong>打开配置应用页面</strong><span>进入“聊天工具栏管理”，选择“配置应用页面”。</span></li>
        <li><strong>填写四项并保存</strong><span>选择 MarketClaw，使用上方名称和 URL 逐项填写后保存。</span></li>
      </ol>
      <p className="admin-toolbar-path">企业微信后台 → 客户联系 → 聊天工具栏管理 → 配置应用页面 → 选择 MarketClaw</p>
    </section>

    <aside className="admin-toolbar-note" aria-label="MarketClaw 固有入口说明">
      <strong>MarketClaw 固有入口会保留</strong>
      <p>这是企业微信第三方应用入口，不属于上述管理员配置页面，本助手不会修改或隐藏它。</p>
    </aside>
  </>;
}
