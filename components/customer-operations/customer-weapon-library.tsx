"use client";

import { useState } from "react";
import type { CustomerProfileResponse, CustomerWeaponOption } from "./types";
import styles from "./customer-operations.module.css";

const TYPE_LABELS: Record<string, string> = {
  product_weapon: "产品资料",
  case_weapon: "案例资料",
  knowledge_weapon: "企业知识",
  script_weapon: "销售话术",
  solution_weapon: "解决方案资料",
  objection_handling: "销售话术",
  progress_action: "解决方案资料",
  enterprise_knowledge: "企业知识"
};

function typeLabel(category: string) {
  return TYPE_LABELS[category] || category || "销售资料";
}

function orderedWeapons(weapons: CustomerWeaponOption[], currentStageId: string) {
  return [...weapons].sort((left, right) => {
    const leftMatch = left.relatedStageId === currentStageId ? 1 : 0;
    const rightMatch = right.relatedStageId === currentStageId ? 1 : 0;
    return rightMatch - leftMatch || left.title.localeCompare(right.title, "zh-CN");
  });
}

export function CustomerWeaponLibrary({ recommendation }: {
  recommendation: CustomerProfileResponse["recommendation"];
}) {
  const [copiedId, setCopiedId] = useState("");
  async function copyTalkTrack(id: string, script: string) {
    try {
      await navigator.clipboard.writeText(script);
      setCopiedId(id);
    } catch {
      setCopiedId("");
    }
  }
  const weapons = recommendation.weapons;
  return <section className={styles.weaponSection} aria-labelledby="customer-weapons-heading">
    <div className={styles.heading}>
      <div><p className={styles.muted}>规则推荐 · 零 AI 调用</p><h3 id="customer-weapons-heading">当前最适合使用的武器</h3></div>
      <span className={styles.weaponCount}>{weapons.length ? `${weapons.length} 项推荐` : "暂无推荐"}</span>
    </div>
    <div className={styles.customerJudgment}>
      <small>当前判断 · {recommendation.scene.label}</small>
      <strong>当前主要问题：{recommendation.judgment}</strong>
      {!recommendation.informationSufficient ? <span>客户信息不足，暂按当前阶段推荐。</span> : null}
    </div>
    {weapons.length ? <div className={styles.weaponGrid}>{weapons.map(weapon => <article className={styles.weaponCard} id={`customer-weapon-${weapon.id}`} key={weapon.id}>
      <div className={styles.weaponSummary}>
        <small>{weapon.salesScenes.map(scene => scene.label).join(" · ")}{weapon.applicableStage ? ` · ${weapon.applicableStage}` : ""}</small>
        <strong>{weapon.title}</strong>
        <span className={styles.recommendationReason}>{weapon.recommendationReason}</span>
      </div>
      <div className={styles.weaponDetails}>
        <p><b>核心用途：</b>{weapon.description || weapon.useScenario || "结合客户情况人工判断使用"}</p>
        <p><b>建议说法：</b>{weapon.script || (weapon.sourceAssetId ? "来源资料需先核对授权后使用" : "尚未配置话术")}</p>
        <p><b>可发送资料：</b>{weapon.knowledgeReference || (weapon.url ? "已配置资料入口" : "暂无独立资料入口")}</p>
        <p><b>下一步动作：</b>{weapon.nextAction || "尚未配置"}</p>
        <div className={styles.weaponActions}>
          {weapon.script ? <button className="secondary-action" type="button" onClick={() => void copyTalkTrack(weapon.id, weapon.script)}>{copiedId === weapon.id ? "已复制" : "复制建议说法"}</button> : null}
          {weapon.url ? <a className="secondary-action" href={weapon.url} target="_blank" rel="noreferrer">查看资料</a> : null}
        </div>
      </div>
    </article>)}</div> : <p className={styles.emptyState}>当前企业尚无可用武器；请由企业管理员在经营配置中维护。</p>}
    <p className={styles.muted} role="status" aria-live="polite">{copiedId ? "建议说法已复制，请核对后自行发送。" : "推荐仅用于辅助判断，不会自动发送。"}</p>
  </section>;
}

export function CustomerWeaponSelector({ weapons, currentStageId }: {
  weapons: CustomerWeaponOption[];
  currentStageId: string;
}) {
  const selectable = orderedWeapons(weapons.filter(weapon => weapon.selectable), currentStageId);
  return <fieldset className={styles.weaponSelector}>
    <legend>本次跟进使用的武器</legend>
    <p className={styles.muted}>仅记录销售人工确认使用的资料；不会自动推荐、复制或发送。</p>
    {selectable.length ? <div className={styles.weaponChoices}>{selectable.map(weapon => <label className={styles.weaponChoice} key={weapon.id}>
      <input type="checkbox" name="arsenalIds" value={weapon.id} />
      <span><strong>{weapon.title}</strong><small>{typeLabel(weapon.category)}{weapon.relatedStageId === currentStageId ? " · 当前阶段" : weapon.applicableStage ? ` · ${weapon.applicableStage}` : ""}</small><span>{weapon.useScenario || weapon.description || "销售确认后引用"}</span></span>
    </label>)}</div> : <p className={styles.emptyState}>当前没有可记录使用的企业武器。</p>}
  </fieldset>;
}
