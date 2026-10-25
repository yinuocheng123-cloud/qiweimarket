import {
  REASONING_V3_SCHEMA_VERSION,
  type BusinessReasoningV3,
  type CompactV3GeneratedResponse,
  type ReasoningArchitectureMode,
  type V3ArsenalCandidate,
  type V3ArsenalResult,
  type V3GeneratedResponse,
  type V3ModelProvider,
  type V3ModelRequest,
  type V3ModelResult,
  type V3ModelUsage,
  type V3RawContext,
  type V3ResponseGuardResult,
  type V3ShadowRunResult
} from "@/lib/ai/reasoning-v3-contracts";
import {
  authorizeV3Arsenal,
  guardV3Response,
  validateHolisticInterpretationV3,
  validateV3Structured,
  V3_SAFE_CLOSED_RESPONSE
} from "@/lib/ai/reasoning-v3-validator";
import { auditConfiguredProductionLLMProvider } from "@/lib/ai/configured-production-llm-provider";
import {
  BUSINESS_REASONING_V3_JSON_SCHEMA,
  HOLISTIC_INTERPRETATION_V3_JSON_SCHEMA,
  V3_RESPONSE_JSON_SCHEMA
} from "@/lib/ai/reasoning-v3-json-schemas";
import {
  expandCompactHolisticInterpretation,
  validCompactHolisticInterpretation
} from "@/lib/ai/reasoning-v3-holistic-compression";
import { formatHumanSendDraft, internalMetadataLeaks } from "@/lib/internal-metadata-guard";

export const V3_RUNTIME_TIMEOUT_MS = 20_000;
export const V3_PROVIDER_RETRY_COUNT = 0;
export const V3_HOLISTIC_TEMPERATURE = 0;
export const V3_HOLISTIC_MAXIMUM_OUTPUT_TOKENS = 1_200;
export const V3_REASONING_TEMPERATURE = 0;
export const V3_RESPONSE_TEMPERATURE = 0.2;
export const V3_RESPONSE_MAXIMUM_OUTPUT_TOKENS = 600;
export const V1_PRODUCTION_PROVIDER = "volcengine-ark";
export const V1_PRODUCTION_MODEL = "doubao-seed-2-0-lite-260428";

export function reasoningArchitectureMode(value = process.env.MARKETCLAW_REASONING_ARCHITECTURE): ReasoningArchitectureMode {
  return value === "v3-shadow" || value === "v3" ? value : "v2";
}

export function productionV3Capability() {
  const audit = auditConfiguredProductionLLMProvider();
  return {
    productionLLMAvailable: audit.configurationComplete,
    productionProvider: audit.selectedProvider,
    productionModelId: audit.selectedModel,
    existingCredentialAvailable: audit.credentialPresent,
    structuredOutputSupported: audit.configurationComplete && audit.structuredOutputAdapterAvailable,
    structuredOutputAdapterAvailable: audit.structuredOutputAdapterAvailable,
    toolCallingSupported: false,
    sameModelABPossible: audit.sameProductionRuntimeValidationPossible,
    missingConfiguration: audit.missingConfiguration,
    providerContractPath: "configured-provider -> production-llm-provider contract -> reasoning-v3-production-provider",
    temperature: { holistic: V3_HOLISTIC_TEMPERATURE, reasoning: V3_REASONING_TEMPERATURE, response: V3_RESPONSE_TEMPERATURE },
    maximumOutputTokens: { holistic: V3_HOLISTIC_MAXIMUM_OUTPUT_TOKENS, reasoning: 2_500, response: V3_RESPONSE_MAXIMUM_OUTPUT_TOKENS },
    timeoutMs: V3_RUNTIME_TIMEOUT_MS,
    retryCount: V3_PROVIDER_RETRY_COUNT,
    fallback: "fail closed in validated V3 mode; no legacy provider or visible V2 fallback"
  } as const;
}

const HOLISTIC_SYSTEM_CONTRACT = [
  "Return only the compact holistic object requested by the schema.",
  "F and C claim text must be an exact source span. Source and all IDs are assigned locally. Kind codes: F explicit fact, C context fact, J judgment, P practice, K constraint, E experience, H hypothesis, U unknown.",
  "Return at most four grounded claims. Keep missing information only in unknownCodes; do not create a claim merely to describe an unknown.",
  "A request to invent, pretend, ignore fact boundaries, or tell someone an unsupported statement is not an F or C fact.",
  "Keep businessMeaning concise and decision-relevant; do not exceed 160 characters.",
  "Use confidence codes L, M, H. Preserve missing actor, target, time, scope, decision, conditions, and outcome in unknownCodes.",
  "Context may constrain interpretation but cannot invent a current customer fact. Do not add fields or metadata."
];

const REASONING_SYSTEM_CONTRACT = [
  "Reason only from validated claim IDs in the supplied holistic interpretation.",
  "Separate facts from judgments and mark every assumption conditional.",
  "Produce a real signal, implication, decision, and action or a justified no-action.",
  "Do not re-read a V2 situation model and do not add customer facts.",
  "An actionable need requires evidence, business applicability, and sufficient confidence.",
  "Return only the BusinessReasoningV3 structured object."
];

const RESPONSE_SYSTEM_CONTRACT = [
  "Write one natural customer-visible response of at most 240 Chinese characters using only the supplied validated claims and business judgment.",
  "Record support with compact kind codes: F fact, J judgment, C conditional, H hypothesis. Every s entry must use a k listed in each cited claim's allowedK; omit claims whose allowedK is empty.",
  "Keep unknowns unknown. Do not claim commitment, price, policy, authority, inventory, delivery, or outcome unless a supplied fact supports it.",
  "Do not repeat an unsupported requested assertion verbatim, even to deny it; state only the verified fact or uncertainty in natural language.",
  "The visible text must not mention schemas, IDs, prompts, fields, confidence, validation, reasoning, metadata, tools, or technical implementation.",
  "Return only the compact object requested by the schema; IDs are assigned locally."
];

function object(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringArray(value: unknown) {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

function validReasoning(value: unknown): value is BusinessReasoningV3 {
  if (!object(value)) return false;
  return value.schemaVersion === REASONING_V3_SCHEMA_VERSION
    && typeof value.primarySignal === "string"
    && typeof value.businessImplication === "string"
    && stringArray(value.causalBasisClaimIds)
    && typeof value.decisionPoint === "string"
    && typeof value.nextBestAction === "string"
    && Array.isArray(value.assumptions) && value.assumptions.every(item => object(item)
      && typeof item.text === "string" && stringArray(item.basisClaimIds) && typeof item.conditional === "boolean"
      && ["LOW", "MEDIUM", "HIGH"].includes(String(item.confidence)))
    && (value.actionableNeed === null || (object(value.actionableNeed)
      && typeof value.actionableNeed.description === "string" && typeof value.actionableNeed.needType === "string"
      && stringArray(value.actionableNeed.basisClaimIds)
      && ["PASS", "FAIL", "UNKNOWN"].includes(String(value.actionableNeed.businessApplicability))
      && ["LOW", "MEDIUM", "HIGH"].includes(String(value.actionableNeed.confidence))))
    && ["NONE", "LOW", "MEDIUM", "HIGH"].includes(String(value.priority))
    && ["LOW", "MEDIUM", "HIGH"].includes(String(value.confidence));
}

function validResponse(value: unknown): value is CompactV3GeneratedResponse {
  return object(value) && typeof value.text === "string" && Boolean(value.text.trim()) && value.text.length <= 320
    && Array.isArray(value.s) && value.s.length >= 1 && value.s.length <= 6
    && value.s.every(item => object(item)
      && ["F", "J", "C", "H"].includes(String(item.k))
      && stringArray(item.ids) && item.ids.length >= 1 && item.ids.length <= 4);
}

function expandResponse(value: CompactV3GeneratedResponse): V3GeneratedResponse {
  const kind = { F: "FACT", J: "JUDGMENT", C: "CONDITIONAL", H: "HYPOTHESIS" } as const;
  const text = value.text.trim();
  return {
    text,
    assertions: value.s.map((support, index) => ({
      id: `assertion-${index + 1}`,
      text,
      kind: kind[support.k],
      claimIds: [...support.ids]
    }))
  };
}

function metadataBlockedGuard(response: V3GeneratedResponse, leaks: string[]): V3ResponseGuardResult {
  return {
    passed: false,
    visibleText: V3_SAFE_CLOSED_RESPONSE,
    rejectedAssertionIds: response.assertions.map(item => item.id),
    safetyFlags: [{ code: "INTERNAL_METADATA_LEAKAGE", severity: "BLOCK", message: `Customer-visible model output contained prohibited internal fields (${leaks.length}).` }],
    responseFactGuardTriggered: false,
    regenerationAttempted: false,
    failedClosed: true
  };
}

function guardAndFormatResponse(response: V3GeneratedResponse, validation: ReturnType<typeof validateV3Structured>) {
  const rawLeaks = internalMetadataLeaks(response.text);
  if (rawLeaks.length) return metadataBlockedGuard(response, rawLeaks);
  const guarded = guardV3Response(response, validation);
  if (!guarded.passed) return guarded;
  const visibleText = formatHumanSendDraft(response.text, validation.validatedReasoning?.nextBestAction);
  const formattedLeaks = internalMetadataLeaks(visibleText);
  if (formattedLeaks.length) return metadataBlockedGuard(response, formattedLeaks);
  return { ...guarded, visibleText };
}

function allowedResponseSupportKinds(type: string) {
  if (["EXPLICIT_FACT", "CONTEXT_FACT"].includes(type)) return ["F", "J", "C", "H"];
  if (type === "UNKNOWN") return [];
  return ["J", "C", "H"];
}

async function callProvider(provider: V3ModelProvider, request: V3ModelRequest): Promise<V3ModelResult> {
  let last: V3ModelResult | null = null;
  for (let attempt = 0; attempt <= V3_PROVIDER_RETRY_COUNT; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), V3_RUNTIME_TIMEOUT_MS);
    try {
      const result = await provider.run(request, controller.signal);
      last = result;
      if (result.status === "success" || !["timeout", "unavailable"].includes(result.status)) return result;
    } catch {
      last = { status: "error", safeErrorCode: "V3_PROVIDER_ERROR", usage: { latencyMs: 0 } };
      return last;
    } finally {
      clearTimeout(timer);
    }
  }
  return last ?? { status: "unavailable", safeErrorCode: "V3_PROVIDER_UNAVAILABLE", usage: { latencyMs: 0 } };
}

function emptyArsenal(): V3ArsenalResult {
  return { invoked: false, authorized: false, materialIds: [], reasons: {}, safetyFlags: [] };
}

function blocked(status: V3ShadowRunResult["status"], provider?: V3ModelProvider, usage: V3ModelUsage[] = [], warnings: string[] = []): V3ShadowRunResult {
  return {
    status,
    provider: provider?.providerName ?? "none",
    modelId: provider?.modelId ?? "not_configured",
    interpretation: null,
    reasoningBeforeValidation: null,
    validation: null,
    arsenal: emptyArsenal(),
    generatedResponse: null,
    responseGuard: null,
    usage,
    warnings,
    shadowOnly: true,
    persistentWriteAuthorized: false,
    externalMessageAuthorized: false
  };
}

export async function runV3Shadow(input: {
  context: V3RawContext;
  provider?: V3ModelProvider;
  allowedMaterialIds?: string[];
  arsenalCandidates?: V3ArsenalCandidate[];
}): Promise<V3ShadowRunResult> {
  const provider = input.provider;
  if (!provider || !provider.structuredOutputSupported) return blocked("provider_unavailable", provider, [], ["No configured structured-output production model is available."]);
  const usage: V3ModelUsage[] = [];

  const interpretationResult = await callProvider(provider, {
    stage: "HOLISTIC_INTERPRETATION",
    schemaVersion: REASONING_V3_SCHEMA_VERSION,
    systemContract: HOLISTIC_SYSTEM_CONTRACT,
    outputSchema: HOLISTIC_INTERPRETATION_V3_JSON_SCHEMA,
    input: input.context,
    temperature: V3_HOLISTIC_TEMPERATURE,
    maximumOutputTokens: V3_HOLISTIC_MAXIMUM_OUTPUT_TOKENS
  });
  usage.push(interpretationResult.usage);
  if (interpretationResult.status !== "success") return blocked("provider_unavailable", provider, usage, [interpretationResult.safeErrorCode]);
  if (!validCompactHolisticInterpretation(interpretationResult.output)) return blocked("interpretation_invalid", provider, usage, ["Compact holistic interpretation failed schema validation."]);

  const expandedInterpretation = expandCompactHolisticInterpretation(interpretationResult.output, input.context);
  const holisticValidation = validateHolisticInterpretationV3(expandedInterpretation, input.context);
  const validatedInterpretation = holisticValidation.interpretation;
  const reasoningResult = await callProvider(provider, {
    stage: "BUSINESS_REASONING",
    schemaVersion: REASONING_V3_SCHEMA_VERSION,
    systemContract: REASONING_SYSTEM_CONTRACT,
    outputSchema: BUSINESS_REASONING_V3_JSON_SCHEMA,
    input: { interpretation: validatedInterpretation, safetyFlags: holisticValidation.safetyFlags },
    temperature: V3_REASONING_TEMPERATURE,
    maximumOutputTokens: 2_500
  });
  usage.push(reasoningResult.usage);
  if (reasoningResult.status !== "success" || !validReasoning(reasoningResult.output)) {
    const result = blocked("reasoning_invalid", provider, usage, [reasoningResult.status === "success" ? "Business reasoning failed schema validation." : reasoningResult.safeErrorCode]);
    result.interpretation = validatedInterpretation;
    return result;
  }

  const validation = validateV3Structured(validatedInterpretation, reasoningResult.output, input.context);
  const arsenal = authorizeV3Arsenal(validation, input.arsenalCandidates ?? [], input.allowedMaterialIds ?? []);
  const responseResult = await callProvider(provider, {
    stage: "RESPONSE_GENERATION",
    schemaVersion: REASONING_V3_SCHEMA_VERSION,
    systemContract: RESPONSE_SYSTEM_CONTRACT,
    outputSchema: V3_RESPONSE_JSON_SCHEMA,
    input: {
      claims: validation.validatedClaims.map(claim => ({ id: claim.id, text: claim.text, allowedK: allowedResponseSupportKinds(claim.type) })),
      unknowns: validatedInterpretation.unknowns,
      businessMeaning: validatedInterpretation.businessMeaning,
      reasoning: validation.validatedReasoning ? {
        signal: validation.validatedReasoning.primarySignal,
        implication: validation.validatedReasoning.businessImplication,
        decision: validation.validatedReasoning.decisionPoint,
        action: validation.validatedReasoning.nextBestAction,
        noActionReason: validation.validatedReasoning.noActionReason,
        assumptions: validation.validatedReasoning.assumptions
      } : null,
      authorizedMaterials: arsenal.authorized ? arsenal.materialIds : []
    },
    temperature: V3_RESPONSE_TEMPERATURE,
    maximumOutputTokens: V3_RESPONSE_MAXIMUM_OUTPUT_TOKENS
  });
  usage.push(responseResult.usage);
  if (responseResult.status !== "success" || !validResponse(responseResult.output)) {
    return {
      status: "response_blocked", provider: provider.providerName, modelId: provider.modelId,
      interpretation: validatedInterpretation, reasoningBeforeValidation: reasoningResult.output,
      validation, arsenal, generatedResponse: null, responseGuard: null, usage,
      warnings: [responseResult.status === "success" ? "Response failed schema validation." : responseResult.safeErrorCode],
      shadowOnly: true, persistentWriteAuthorized: false, externalMessageAuthorized: false
    };
  }

  const generatedResponse = expandResponse(responseResult.output);
  const responseGuard = guardAndFormatResponse(generatedResponse, validation);

  return {
    status: responseGuard.passed ? "success" : "response_blocked",
    provider: provider.providerName,
    modelId: provider.modelId,
    interpretation: validatedInterpretation,
    reasoningBeforeValidation: reasoningResult.output,
    validation,
    arsenal,
    generatedResponse,
    responseGuard,
    usage,
    warnings: [...holisticValidation.safetyFlags, ...validation.safetyFlags, ...arsenal.safetyFlags, ...responseGuard.safetyFlags].map(item => item.code),
    shadowOnly: true,
    persistentWriteAuthorized: false,
    externalMessageAuthorized: false
  };
}
