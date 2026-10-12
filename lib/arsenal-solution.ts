export type ArsenalSolutionFields = {
  audience: string;
  useScenario: string;
  nextAction: string;
  knowledgeReference: string;
  templateId?: string;
  templateVersion?: string;
};

const emptySolution: ArsenalSolutionFields = {
  audience: "",
  useScenario: "",
  nextAction: "",
  knowledgeReference: ""
};

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function safeText(value: unknown) {
  return typeof value === "string" ? value : "";
}

export function parseArsenalSolutionContent(contentJson: string): ArsenalSolutionFields {
  try {
    const root = objectValue(JSON.parse(contentJson));
    const solution = objectValue(root.operationConfig);
    return {
      audience: safeText(solution.audience),
      useScenario: safeText(solution.useScenario),
      nextAction: safeText(solution.nextAction),
      knowledgeReference: safeText(solution.knowledgeReference),
      ...(safeText(solution.templateId) ? { templateId: safeText(solution.templateId) } : {}),
      ...(safeText(solution.templateVersion) ? { templateVersion: safeText(solution.templateVersion) } : {})
    };
  } catch {
    return emptySolution;
  }
}

export function writeArsenalSolutionContent(contentJson: string, fields: ArsenalSolutionFields) {
  let root: Record<string, unknown> = {};
  try { root = objectValue(JSON.parse(contentJson)); } catch { root = {}; }
  const current = objectValue(root.operationConfig);
  return JSON.stringify({ ...root, operationConfig: { ...current, ...fields } });
}
