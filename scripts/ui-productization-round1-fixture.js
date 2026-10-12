const assert = require("node:assert/strict");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { loadTypescriptModule } = require("./typescript-module-loader");

assert.notEqual(process.env.NODE_ENV, "production", "UI acceptance fixtures are forbidden in production");
const target = new URL(process.env.DATABASE_URL || "");
assert.equal(target.hostname, "127.0.0.1", "UI acceptance fixtures require a loopback database");
assert.equal(target.port, "55446", "UI acceptance fixtures require the dedicated local port");
assert.equal(target.pathname, "/marketclaw_ui_v126", "UI acceptance fixtures require the dedicated local database");

const prisma = new PrismaClient();
const credentials = loadTypescriptModule(path.join(__dirname, "..", "lib/auth/production-credentials.ts"));
const password = "MarketClaw-UI-2026!";

const ids = {
  enterprise: "ui-v126-enterprise",
  pack: "ui-v126-business-pack",
  sales: "ui-v126-sales",
  customerYunqi: "ui-v126-customer-yunqi",
  customerFanmu: "ui-v126-customer-fanmu",
  customerJiangnan: "ui-v126-customer-jiangnan"
};

const stages = [
  ["ui-v126-stage-01", "recognize", "认识客户", "建立初步连接，让客户了解企业。"],
  ["ui-v126-stage-02", "understand", "了解需求", "了解客户现状、问题和合作机会。"],
  ["ui-v126-stage-03", "value", "认可价值", "让客户理解合作价值，避免价格竞争。"],
  ["ui-v126-stage-04", "solution", "沟通方案", "围绕客户需求形成合作方案。"],
  ["ui-v126-stage-05", "start", "开始合作", "通过样品、小单验证合作。"],
  ["ui-v126-stage-06", "continue", "持续合作", "扩大合作范围，形成稳定合作。"],
  ["ui-v126-stage-07", "long_term", "长期经营", "形成长期伙伴关系。"]
];

const tags = [
  ["ui-v126-tag-quality", "品质导向", "关注稳定交付与成品效果"],
  ["ui-v126-tag-designer", "设计师渠道", "由设计师影响选材与方案"],
  ["ui-v126-tag-premium", "高端住宅", "高端私宅与大宅项目"],
  ["ui-v126-tag-supply", "供应链痛点", "关注材料协同与交付稳定性"]
];

const weapons = [
  {
    id: "ui-v126-weapon-value",
    relatedStageId: stages[2][0],
    title: "为什么原木需要精配",
    category: "product_weapon",
    description: "用选材、纹理与含水率协同说明精配对最终效果的价值。",
    script: "可以先不比较单价，我们一起看成品稳定性由哪些环节决定，再判断精配是否值得。",
    operationConfig: {
      audience: "关注品质与成品效果的整装客户",
      useScenario: "客户认为供应商差异不大，沟通容易停留在单价。",
      nextAction: "邀请客户查看同材质的普通配料与精配样板。",
      knowledgeReference: "企业知识：原木精配工艺说明"
    }
  },
  {
    id: "ui-v126-weapon-case",
    relatedStageId: stages[2][0],
    title: "高端私宅色差控制案例",
    category: "case_weapon",
    description: "展示大宅项目如何通过批次管理与预排版降低色差风险。",
    script: "这个案例和您项目的材质组合接近，重点可以看它如何提前处理批次与纹理差异。",
    operationConfig: {
      audience: "高端住宅、设计师渠道",
      useScenario: "客户担心天然材料色差，尚未形成专业判断标准。",
      nextAction: "确认客户最关注的空间和验收样板标准。",
      knowledgeReference: "案例库：湖畔私宅木作项目"
    }
  },
  {
    id: "ui-v126-weapon-solution",
    relatedStageId: stages[3][0],
    title: "项目材料协同方案",
    category: "solution_weapon",
    description: "把选材、打样、确认与批次交付组织成可执行方案。",
    script: "我们可以把风险点拆到选材、样板确认和批次交付三个节点，每一步都有明确确认结果。",
    operationConfig: {
      audience: "整装公司与工程项目客户",
      useScenario: "客户需求已经明确，需要形成双方可执行的合作方案。",
      nextAction: "约定方案确认会并锁定样板节点。",
      knowledgeReference: "解决方案：整木项目材料协同"
    }
  },
  {
    id: "ui-v126-weapon-script",
    relatedStageId: stages[1][0],
    title: "需求洞察沟通提纲",
    category: "script_weapon",
    description: "帮助销售从项目背景、成品目标和供应链问题了解真实需求。",
    script: "为了避免后面反复调整，我想先了解三个问题：项目节点、最在意的成品效果，以及过去合作中最困扰您的环节。",
    operationConfig: {
      audience: "首次深度沟通的潜力客户",
      useScenario: "已建立联系，但客户需求和决策重点尚不清晰。",
      nextAction: "整理客户问题清单并确认优先级。",
      knowledgeReference: "销售方法：整木客户需求访谈"
    }
  },
  {
    id: "ui-v126-weapon-knowledge",
    relatedStageId: stages[2][0],
    title: "原木稳定性知识卡",
    category: "knowledge_weapon",
    description: "解释含水率、养生周期和使用环境对稳定性的影响。",
    script: "天然材料的稳定不是单一指标决定的，需要把含水率、养生和实际使用环境一起看。",
    operationConfig: {
      audience: "关注开裂、变形与售后风险的客户",
      useScenario: "客户提出开裂或稳定性问题，需要建立专业认知。",
      nextAction: "收集项目环境与工艺要求，给出针对性说明。",
      knowledgeReference: "企业知识：木材稳定性基础"
    }
  }
];

async function main() {
  const passwordHash = await credentials.hashUserPassword(password);

  await prisma.enterprise.upsert({
    where: { id: ids.enterprise },
    update: { name: "木作经营示范企业", enterpriseStatus: "active" },
    create: { id: ids.enterprise, name: "木作经营示范企业", enterpriseStatus: "active" }
  });
  await prisma.businessPack.upsert({
    where: { id: ids.pack },
    update: { name: "整木行业 BusinessPack 1.0", enabled: true },
    create: { id: ids.pack, enterpriseId: ids.enterprise, name: "整木行业 BusinessPack 1.0", enabled: true }
  });
  await prisma.user.upsert({
    where: { email: "owner-acceptance@marketclaw.local" },
    update: { enterpriseId: ids.enterprise, name: "负责人验收销售", role: "sales", enabled: true, passwordHash },
    create: { id: ids.sales, enterpriseId: ids.enterprise, name: "负责人验收销售", email: "owner-acceptance@marketclaw.local", role: "sales", enabled: true, passwordHash }
  });

  for (const [id, value, label, description] of stages) {
    await prisma.stageOption.upsert({
      where: { id },
      update: { value, label, description, sortOrder: Number(id.slice(-2)) * 10, enabled: true },
      create: { id, enterpriseId: ids.enterprise, value, label, description, sortOrder: Number(id.slice(-2)) * 10, enabled: true }
    });
  }
  for (const [id, name, description] of tags) {
    await prisma.customerTag.upsert({
      where: { id },
      update: { name, description, enabled: true },
      create: { id, enterpriseId: ids.enterprise, name, description, enabled: true }
    });
  }

  const customerFixtures = [
    {
      id: ids.customerYunqi,
      stageId: stages[2][0],
      name: "云栖整装",
      contact: "采购负责人 林总",
      stage: "value",
      coreNeed: "建立高端项目原木品质标准，降低交付后的色差争议。",
      obstacle: "客户仍在用单价比较供应商，对精配价值认知不足。",
      stakeholderRead: "采购关注成本，设计负责人关注成品效果。",
      lastCommunication: "客户认可工艺差异，提出希望看同材质样板。",
      risk: "若继续围绕价格沟通，容易回到同质化比价。",
      opportunity: "样板展示可以把价值判断从口头说明转为可见证据。",
      nextAction: "周一发送精配价值说明，并确认看样时间。",
      nextFollowUpAt: new Date("2026-09-28T02:00:00.000Z"),
      lastFollowUpAt: new Date("2026-09-26T07:30:00.000Z")
    },
    {
      id: ids.customerFanmu,
      stageId: stages[3][0],
      name: "梵木设计事务所",
      contact: "主案设计师 周老师",
      stage: "solution",
      coreNeed: "把设计效果、选材标准与交付节点形成协同方案。",
      obstacle: "方案涉及多方确认，节点责任尚未统一。",
      stakeholderRead: "设计师影响选材，业主负责最终确认。",
      lastCommunication: "已确认重点空间，等待材料协同方案。",
      risk: "确认节点不清会导致后期反复打样。",
      opportunity: "方案会可一次性对齐设计、采购和交付。",
      nextAction: "整理材料协同方案并预约周三方案会。",
      nextFollowUpAt: new Date("2026-09-30T06:00:00.000Z"),
      lastFollowUpAt: new Date("2026-09-25T09:10:00.000Z")
    },
    {
      id: ids.customerJiangnan,
      stageId: stages[1][0],
      name: "江南府私宅项目",
      contact: "项目经理 赵工",
      stage: "understand",
      coreNeed: "确认项目用材范围、效果要求与进场节奏。",
      obstacle: "客户信息分散，尚未明确核心决策人。",
      stakeholderRead: "项目经理负责收集需求，业主关注最终效果。",
      lastCommunication: "已建立联系，客户提供了初步平面方案。",
      risk: "需求未核清前直接报价会产生误差。",
      opportunity: "通过需求访谈可快速识别高价值空间。",
      nextAction: "完成需求访谈，确认重点空间和预算边界。",
      nextFollowUpAt: new Date("2026-10-01T02:30:00.000Z"),
      lastFollowUpAt: new Date("2026-09-24T03:20:00.000Z")
    }
  ];
  for (const customer of customerFixtures) {
    const { stageId, ...profile } = customer;
    await prisma.customer.upsert({
      where: { id: customer.id },
      update: { ...profile, currentStageId: stageId },
      create: {
        ...profile,
        enterpriseId: ids.enterprise,
        businessPackId: ids.pack,
        currentStageId: stageId,
        createdByUserId: ids.sales
      }
    });
  }

  await prisma.customerTagAssignment.deleteMany({ where: { enterpriseId: ids.enterprise, customerId: { in: customerFixtures.map(item => item.id) } } });
  await prisma.customerTagAssignment.createMany({ data: [
    { enterpriseId: ids.enterprise, customerId: ids.customerYunqi, tagId: tags[0][0] },
    { enterpriseId: ids.enterprise, customerId: ids.customerYunqi, tagId: tags[3][0] },
    { enterpriseId: ids.enterprise, customerId: ids.customerFanmu, tagId: tags[1][0] },
    { enterpriseId: ids.enterprise, customerId: ids.customerFanmu, tagId: tags[2][0] },
    { enterpriseId: ids.enterprise, customerId: ids.customerJiangnan, tagId: tags[2][0] }
  ] });

  for (const weapon of weapons) {
    const data = {
      enterpriseId: ids.enterprise,
      businessPackId: ids.pack,
      relatedStageId: weapon.relatedStageId,
      title: weapon.title,
      category: weapon.category,
      description: weapon.description,
      script: weapon.script,
      contentJson: JSON.stringify({ operationConfig: weapon.operationConfig }),
      status: "published"
    };
    await prisma.arsenalItem.upsert({ where: { id: weapon.id }, update: data, create: { id: weapon.id, ...data } });
  }

  const records = [
    {
      id: "ui-v126-record-yunqi",
      customerId: ids.customerYunqi,
      operator: "负责人验收销售",
      originalCommunication: "客户希望直观看到精配与普通配料的差别。",
      actionTaken: "发送高端私宅色差控制案例",
      nextAction: "确认看样时间",
      arsenalIdsJson: JSON.stringify([weapons[1].id]),
      createdAt: new Date("2026-09-26T07:30:00.000Z")
    },
    {
      id: "ui-v126-record-fanmu",
      customerId: ids.customerFanmu,
      operator: "负责人验收销售",
      originalCommunication: "设计师希望明确材料确认和交付节点。",
      actionTaken: "梳理项目重点空间与节点",
      nextAction: "提交材料协同方案",
      arsenalIdsJson: JSON.stringify([weapons[2].id]),
      createdAt: new Date("2026-09-25T09:10:00.000Z")
    },
    {
      id: "ui-v126-record-jiangnan",
      customerId: ids.customerJiangnan,
      operator: "负责人验收销售",
      originalCommunication: "客户提供了初步平面方案，需求仍需核清。",
      actionTaken: "发送需求访谈提纲",
      nextAction: "完成需求访谈",
      arsenalIdsJson: JSON.stringify([weapons[3].id]),
      createdAt: new Date("2026-09-24T03:20:00.000Z")
    }
  ];
  for (const record of records) {
    await prisma.battleRecord.upsert({
      where: { id: record.id },
      update: record,
      create: {
        ...record,
        businessPackId: ids.pack,
        analysisJson: "{}",
        finalReply: ""
      }
    });
  }

  console.log(JSON.stringify({
    status: "UI_PRODUCTIZATION_ROUND1_FIXTURE_READY",
    loginEmail: "owner-acceptance@marketclaw.local",
    role: "sales",
    customerId: ids.customerYunqi,
    customerPath: `/wecom-sidebar/customer-sandbox?customerId=${ids.customerYunqi}&context=manual`,
    weaponPath: `/wecom-sidebar/arsenal?customerId=${ids.customerYunqi}&context=manual`
  }, null, 2));
}

main().finally(() => prisma.$disconnect()).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
