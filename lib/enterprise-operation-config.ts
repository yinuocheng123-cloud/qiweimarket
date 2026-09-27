import { parseArsenalSolutionContent, writeArsenalSolutionContent, type ArsenalSolutionFields } from "@/lib/arsenal-solution";
import { WHOLE_WOOD_BUSINESS_PACK_V1, WHOLE_WOOD_TEMPLATE_ID } from "@/lib/business-pack/whole-wood-v1";
import { prisma } from "@/lib/prisma";

export const SALES_RULE_TYPES = [
  { value: "brand_expression", label: "品牌表达" },
  { value: "communication_style", label: "沟通风格" },
  { value: "prohibited", label: "禁止事项" }
] as const;

export const SALES_ASSET_CATEGORIES = [
  { value: "product_weapon", label: "产品武器" },
  { value: "case_weapon", label: "案例武器" },
  { value: "objection_handling", label: "异议处理" },
  { value: "progress_action", label: "推进动作" }
] as const;

function installedTemplate(assets: Array<{ contentJson: string }>) {
  const marker = assets.map(item => parseArsenalSolutionContent(item.contentJson)).find(item => item.templateId === WHOLE_WOOD_TEMPLATE_ID);
  return marker ? {
    id: WHOLE_WOOD_BUSINESS_PACK_V1.id,
    name: WHOLE_WOOD_BUSINESS_PACK_V1.name,
    industry: WHOLE_WOOD_BUSINESS_PACK_V1.industry,
    version: marker.templateVersion || WHOLE_WOOD_BUSINESS_PACK_V1.version,
    initializedAt: ""
  } : null;
}

export async function readEnterpriseOperationConfig(enterpriseId: string) {
  const [customerCategories, customerTags, salesStages, communicationRules, salesAssets, businessPack] = await Promise.all([
    prisma.customerCategory.findMany({ where: { enterpriseId }, orderBy: [{ enabled: "desc" }, { name: "asc" }] }),
    prisma.customerTag.findMany({ where: { enterpriseId }, orderBy: [{ enabled: "desc" }, { name: "asc" }] }),
    prisma.stageOption.findMany({ where: { enterpriseId }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] }),
    prisma.salesRule.findMany({ where: { enterpriseId }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }] }),
    prisma.arsenalItem.findMany({
      where: { enterpriseId }, orderBy: { title: "asc" },
      select: { id: true, title: true, category: true, description: true, script: true, contentJson: true, status: true, relatedStageId: true, sourceAssetId: true }
    }),
    prisma.businessPack.findFirst({ where: { enterpriseId, enabled: true }, orderBy: { id: "asc" }, select: { id: true } })
  ]);
  const summary = {
    customerCategoryCount: customerCategories.length,
    customerTagCount: customerTags.length,
    salesStageCount: salesStages.length,
    communicationRuleCount: communicationRules.length,
    salesAssetCount: salesAssets.length
  };
  const weaponsByStage = new Map<string, Array<{ id: string; name: string }>>();
  for (const asset of salesAssets) {
    if (!asset.relatedStageId) continue;
    const weapons = weaponsByStage.get(asset.relatedStageId) ?? [];
    weapons.push({ id: asset.id, name: asset.title });
    weaponsByStage.set(asset.relatedStageId, weapons);
  }
  const stageInstances = salesStages.map((stage, index) => ({
    ...stage,
    code: stage.value,
    name: stage.label,
    customerStatusDescription: stage.description,
    stageGoal: stage.goal,
    keyActions: stage.recommendedActions,
    completionCriteria: stage.aiRules,
    recommendedWeapons: weaponsByStage.get(stage.id) ?? [],
    nextStage: salesStages[index + 1] ? {
      id: salesStages[index + 1].id,
      code: salesStages[index + 1].value,
      name: salesStages[index + 1].label
    } : null
  }));
  return {
    customerCategories,
    customerTags,
    salesStages: stageInstances,
    communicationRules,
    salesAssets: salesAssets.map(({ sourceAssetId, contentJson, script, ...item }) => ({
      ...item, ...parseArsenalSolutionContent(contentJson), talkTrack: script, sourceLocked: Boolean(sourceAssetId)
    })),
    availableTemplates: [{
      id: WHOLE_WOOD_BUSINESS_PACK_V1.id,
      name: WHOLE_WOOD_BUSINESS_PACK_V1.name,
      industry: WHOLE_WOOD_BUSINESS_PACK_V1.industry,
      version: WHOLE_WOOD_BUSINESS_PACK_V1.version,
      stages: WHOLE_WOOD_BUSINESS_PACK_V1.stages.map((stage, index) => ({
        code: stage.value,
        name: stage.label,
        customerStatusDescription: stage.description,
        stageGoal: stage.goal,
        keyActions: stage.recommendedActions,
        completionCriteria: stage.aiRules,
        nextStageCode: WHOLE_WOOD_BUSINESS_PACK_V1.stages[index + 1]?.value ?? null
      })),
      contents: {
        customerCategories: WHOLE_WOOD_BUSINESS_PACK_V1.customerCategories.length,
        customerTags: WHOLE_WOOD_BUSINESS_PACK_V1.customerTags.length,
        salesStages: WHOLE_WOOD_BUSINESS_PACK_V1.stages.length,
        communicationRules: WHOLE_WOOD_BUSINESS_PACK_V1.communicationRules.length,
        salesAssets: WHOLE_WOOD_BUSINESS_PACK_V1.weapons.length
      }
    }],
    templateStatus: {
      installed: installedTemplate(salesAssets),
      canInitialize: Boolean(businessPack) && Object.values(summary).every(count => count === 0)
    },
    summary
  };
}

export type InitializeOperationTemplateResult =
  | { status: "initialized"; created: { customerCategories: number; customerTags: number; salesStages: number; communicationRules: number; salesAssets: number } }
  | { status: "already_initialized" }
  | { status: "configuration_not_empty" }
  | { status: "business_pack_missing" };

export async function initializeEnterpriseOperationTemplate(enterpriseId: string, templateId: string): Promise<InitializeOperationTemplateResult> {
  if (templateId !== WHOLE_WOOD_TEMPLATE_ID) throw new Error("OPERATION_TEMPLATE_NOT_SUPPORTED");
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`operation-template:${enterpriseId}`}))`;
    const businessPack = await tx.businessPack.findFirst({ where: { enterpriseId, enabled: true }, orderBy: { id: "asc" }, select: { id: true } });
    if (!businessPack) return { status: "business_pack_missing" };
    const existingAssets = await tx.arsenalItem.findMany({ where: { enterpriseId }, select: { contentJson: true } });
    if (installedTemplate(existingAssets)) return { status: "already_initialized" };
    const counts = await Promise.all([
      tx.customerCategory.count({ where: { enterpriseId } }),
      tx.customerTag.count({ where: { enterpriseId } }),
      tx.stageOption.count({ where: { enterpriseId } }),
      tx.salesRule.count({ where: { enterpriseId } }),
      tx.arsenalItem.count({ where: { enterpriseId } })
    ]);
    if (counts.some(count => count > 0)) return { status: "configuration_not_empty" };

    const categories = await tx.customerCategory.createMany({ data: WHOLE_WOOD_BUSINESS_PACK_V1.customerCategories.map(item => ({ enterpriseId, ...item })) });
    const tags = await tx.customerTag.createMany({ data: WHOLE_WOOD_BUSINESS_PACK_V1.customerTags.map(name => ({ enterpriseId, name })) });
    const stages = await tx.stageOption.createMany({ data: WHOLE_WOOD_BUSINESS_PACK_V1.stages.map((item, index) => ({ enterpriseId, ...item, sortOrder: index * 10 })) });
    const stageRows = await tx.stageOption.findMany({
      where: { enterpriseId, value: { in: WHOLE_WOOD_BUSINESS_PACK_V1.stages.map(item => item.value) } }, select: { id: true, value: true }
    });
    if (stageRows.length !== WHOLE_WOOD_BUSINESS_PACK_V1.stages.length) throw new Error("OPERATION_TEMPLATE_STAGE_INIT_INCOMPLETE");
    const stageIds = new Map(stageRows.map(item => [item.value, item.id]));
    const rules = await tx.salesRule.createMany({ data: WHOLE_WOOD_BUSINESS_PACK_V1.communicationRules.map(item => ({ enterpriseId, ...item })) });
    const weapons = await tx.arsenalItem.createMany({ data: WHOLE_WOOD_BUSINESS_PACK_V1.weapons.map(item => ({
      enterpriseId,
      businessPackId: businessPack.id,
      title: item.name,
      category: item.category,
      description: item.material,
      script: item.talkTrack,
      contentJson: writeArsenalSolutionContent("{}", {
        audience: item.audience,
        useScenario: item.useScenario,
        nextAction: item.nextAction,
        knowledgeReference: item.knowledgeReference,
        templateId: WHOLE_WOOD_BUSINESS_PACK_V1.id,
        templateVersion: WHOLE_WOOD_BUSINESS_PACK_V1.version
      }),
      relatedStageId: stageIds.get(item.stage),
      status: "published"
    })) });

    return { status: "initialized", created: {
      customerCategories: categories.count,
      customerTags: tags.count,
      salesStages: stages.count,
      communicationRules: rules.count,
      salesAssets: weapons.count
    } };
  });
}

export function arsenalSolutionContent(contentJson: string, fields: ArsenalSolutionFields) {
  return writeArsenalSolutionContent(contentJson, fields);
}

// Reserved server-only read surface for future AI context composition. This release
// deliberately does not call it from the existing AI chain.
export async function readEnterpriseOperationContext(enterpriseId: string) {
  const [customerCategories, customerTags, salesStages, communicationRules, salesAssets] = await Promise.all([
    prisma.customerCategory.findMany({ where: { enterpriseId, enabled: true }, select: { name: true, description: true, focusPoints: true } }),
    prisma.customerTag.findMany({ where: { enterpriseId, enabled: true }, select: { name: true, description: true } }),
    prisma.stageOption.findMany({ where: { enterpriseId, enabled: true }, orderBy: { sortOrder: "asc" }, select: { id: true, value: true, label: true, description: true, goal: true, recommendedActions: true, aiRules: true } }),
    prisma.salesRule.findMany({ where: { enterpriseId, enabled: true }, orderBy: { priority: "asc" }, select: { ruleType: true, content: true, priority: true } }),
    prisma.arsenalItem.findMany({ where: { enterpriseId, status: "published" }, select: { id: true, title: true, category: true, description: true, script: true, contentJson: true, relatedStageId: true } })
  ]);
  return {
    template: installedTemplate(salesAssets),
    customerCategories,
    customerTags,
    salesStages: salesStages.map((stage, index) => ({
      id: stage.id,
      code: stage.value,
      name: stage.label,
      customerStatusDescription: stage.description,
      stageGoal: stage.goal,
      keyActions: stage.recommendedActions,
      completionCriteria: stage.aiRules,
      recommendedWeapons: salesAssets.filter(asset => asset.relatedStageId === stage.id).map(asset => ({ id: asset.id, name: asset.title })),
      nextStage: salesStages[index + 1] ? { code: salesStages[index + 1].value, name: salesStages[index + 1].label } : null
    })),
    communicationRules,
    salesAssets: salesAssets.map(({ contentJson, script, ...item }) => ({
      ...item, ...parseArsenalSolutionContent(contentJson), talkTrack: script, customerMaterial: item.description
    }))
  };
}
