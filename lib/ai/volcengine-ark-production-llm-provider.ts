import type {
  ProductionLLMCapabilities,
  ProductionLLMConfigurationAudit,
  ProductionLLMErrorCode,
  ProductionLLMHealth,
  ProductionLLMProvider,
  ProductionLLMResult,
  ProductionLLMUsage,
  StructuredInvocation,
  TextInvocation
} from "@/lib/ai/production-llm-provider";
import { recordAiProviderCall } from "@/lib/ai/usage-ledger";

type EnvironmentLike = Record<string, string | undefined>;
type HttpResponseLike = { ok: boolean; status: number; json: () => Promise<unknown> };
export type ArkHttpTransport = (url: string, init: {
  method: "POST";
  headers: Record<string, string>;
  body: string;
  signal: AbortSignal;
}) => Promise<HttpResponseLike>;

type ArkConfig = {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  timeoutMs: number;
  transport: ArkHttpTransport;
};

type ArkEnvelope = {
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; total_tokens?: unknown };
};

const PROVIDER = "volcengine-ark";
const DEFAULT_TIMEOUT_MS = 20_000;
const MAXIMUM_REQUEST_BYTES = 250_000;
const MAXIMUM_RESPONSE_BYTES = 200_000;

function value(env: EnvironmentLike, name: string) {
  return env[name]?.trim() ?? "";
}

function approvedBaseUrl(raw: string) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:"
      && url.hostname === "ark.cn-beijing.volces.com"
      && url.pathname.replace(/\/$/, "") === "/api/v3"
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
}

export function auditProductionLLMConfiguration(env: EnvironmentLike = process.env): ProductionLLMConfigurationAudit {
  const selectedProvider = value(env, "MARKETCLAW_LLM_PROVIDER").toLowerCase();
  const selectedModel = value(env, "MARKETCLAW_LLM_MODEL");
  const baseUrl = value(env, "MARKETCLAW_LLM_BASE_URL");
  const credentialPresent = Boolean(value(env, "ARK_API_KEY"));
  const missingConfiguration: string[] = [];
  if (selectedProvider !== PROVIDER) missingConfiguration.push("MARKETCLAW_LLM_PROVIDER=volcengine-ark");
  if (!selectedModel) missingConfiguration.push("MARKETCLAW_LLM_MODEL");
  if (!baseUrl || !approvedBaseUrl(baseUrl)) missingConfiguration.push("MARKETCLAW_LLM_BASE_URL=https://ark.cn-beijing.volces.com/api/v3");
  if (!credentialPresent) missingConfiguration.push("ARK_API_KEY");
  const configurationComplete = missingConfiguration.length === 0;
  return {
    selectedProvider: selectedProvider || PROVIDER,
    selectedModel: selectedModel || "not_configured",
    providerConfigured: selectedProvider === PROVIDER,
    modelConfigured: Boolean(selectedModel),
    baseUrlConfigured: Boolean(baseUrl && approvedBaseUrl(baseUrl)),
    credentialPresent,
    credentialEnvironmentVariable: "ARK_API_KEY",
    configurationComplete,
    structuredOutputAdapterAvailable: true,
    sameProductionRuntimeValidationPossible: configurationComplete,
    missingConfiguration
  };
}

function defaultTransport(url: string, init: Parameters<ArkHttpTransport>[1]) {
  return fetch(url, { ...init, redirect: "error", cache: "no-store" });
}

export function configuredProductionLLMProvider(
  env: EnvironmentLike = process.env,
  transport: ArkHttpTransport = defaultTransport
): VolcengineArkProductionLLMProvider | undefined {
  const audit = auditProductionLLMConfiguration(env);
  if (!audit.configurationComplete) return undefined;
  const timeout = Number(value(env, "MARKETCLAW_LLM_TIMEOUT_MS"));
  return new VolcengineArkProductionLLMProvider({
    baseUrl: value(env, "MARKETCLAW_LLM_BASE_URL").replace(/\/$/, ""),
    apiKey: value(env, "ARK_API_KEY"),
    modelId: value(env, "MARKETCLAW_LLM_MODEL"),
    timeoutMs: Number.isFinite(timeout) && timeout >= 1_000 && timeout <= 60_000 ? timeout : DEFAULT_TIMEOUT_MS,
    transport
  });
}

function numeric(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function usage(envelope: ArkEnvelope | undefined, startedAt: number): ProductionLLMUsage {
  return {
    latencyMs: Date.now() - startedAt,
    inputTokens: numeric(envelope?.usage?.prompt_tokens),
    outputTokens: numeric(envelope?.usage?.completion_tokens),
    totalTokens: numeric(envelope?.usage?.total_tokens)
  };
}

function failure<T>(status: "unavailable" | "timeout" | "rate_limited" | "invalid_output" | "configuration_error" | "error", safeErrorCode: ProductionLLMErrorCode, startedAt: number): ProductionLLMResult<T> {
  return { status, safeErrorCode, usage: { latencyMs: Date.now() - startedAt } };
}

function structuredContent(content: unknown) {
  if (typeof content !== "string" || !content || content.length > MAXIMUM_RESPONSE_BYTES) return undefined;
  try {
    const parsed = JSON.parse(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    return JSON.stringify(parsed).length <= MAXIMUM_RESPONSE_BYTES ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export class VolcengineArkProductionLLMProvider implements ProductionLLMProvider {
  readonly providerName = PROVIDER;
  readonly modelId: string;

  constructor(private readonly config: ArkConfig) {
    this.modelId = config.modelId;
  }

  capabilities(): ProductionLLMCapabilities {
    return {
      provider: this.providerName,
      modelId: this.modelId,
      structuredOutput: true,
      textOutput: true,
      toolCalling: false,
      transport: "http",
      timeoutMs: this.config.timeoutMs,
      retryOwnedByCaller: false,
      credentialPresent: Boolean(this.config.apiKey),
      configurationComplete: true
    };
  }

  async healthCheck(signal?: AbortSignal): Promise<ProductionLLMHealth> {
    const result = await this.invokeStructured<{ ok?: unknown; schemaVersion?: unknown; modelId?: unknown }>({
      operation: "PROVIDER_HEALTH_CHECK",
      schemaName: "marketclaw_provider_health",
      schemaVersion: "marketclaw.provider.health.v1",
      jsonSchema: { type: "object", additionalProperties: false, required: ["ok", "schemaVersion", "modelId"], properties: { ok: { const: true }, schemaVersion: { const: "marketclaw.provider.health.v1" }, modelId: { const: this.modelId } } },
      systemContract: ["Return only the requested health object. Do not use business data or external tools."],
      input: { probe: "marketclaw-structured-output" },
      temperature: 0,
      maximumOutputTokens: 64
    }, signal);
    const exact = result.status === "success" && Object.keys(result.output).sort().join(",") === "modelId,ok,schemaVersion";
    if (result.status === "success" && exact && result.output.ok === true && result.output.schemaVersion === "marketclaw.provider.health.v1" && result.output.modelId === this.modelId) {
      return { status: "ready", provider: this.providerName, modelId: this.modelId, reachable: true, credentialAccepted: true, modelCallable: true, structuredOutputAvailable: true, latencyMs: result.usage.latencyMs };
    }
    const code = result.status === "success" ? "INVALID_PROVIDER_RESPONSE" : result.safeErrorCode;
    return {
      status: code === "PROVIDER_AUTH_FAILED"
        ? "authentication_failed"
        : code === "MODEL_NOT_AVAILABLE"
          ? "model_unavailable"
          : code === "INVALID_PROVIDER_RESPONSE"
            ? "invalid_response"
            : "provider_unavailable",
      safeErrorCode: code,
      provider: this.providerName,
      modelId: this.modelId,
      reachable: !["PROVIDER_UNAVAILABLE", "PROVIDER_TIMEOUT"].includes(code),
      credentialAccepted: code !== "PROVIDER_AUTH_FAILED",
      modelCallable: false,
      structuredOutputAvailable: false,
      latencyMs: result.usage.latencyMs
    };
  }

  async invokeStructured<T = unknown>(request: StructuredInvocation, signal?: AbortSignal): Promise<ProductionLLMResult<T>> {
    const result = await this.invoke<T>(request, true, signal);
    await recordAiProviderCall({ provider: this.providerName, model: this.modelId, status: result.status, usage: result.usage });
    return result;
  }

  async invokeText(request: TextInvocation, signal?: AbortSignal): Promise<ProductionLLMResult<string>> {
    const result = await this.invoke<string>(request, false, signal);
    await recordAiProviderCall({ provider: this.providerName, model: this.modelId, status: result.status, usage: result.usage });
    return result;
  }

  private async invoke<T>(request: StructuredInvocation | TextInvocation, structured: boolean, parentSignal?: AbortSignal): Promise<ProductionLLMResult<T>> {
    const startedAt = Date.now();
    const controller = new AbortController();
    const abort = () => controller.abort();
    parentSignal?.addEventListener("abort", abort, { once: true });
    if (parentSignal?.aborted) controller.abort();
    const timer = setTimeout(abort, this.config.timeoutMs);
    const messages = [
      { role: "system", content: request.systemContract.join("\n") },
      { role: "user", content: JSON.stringify({ operation: request.operation, input: request.input }) }
    ];
    const body = {
      model: this.modelId,
      messages,
      thinking: { type: "disabled" },
      temperature: request.temperature,
      max_tokens: request.maximumOutputTokens,
      stream: false,
      ...(structured && "jsonSchema" in request ? {
        response_format: { type: "json_schema", json_schema: { name: request.schemaName, strict: true, schema: request.jsonSchema } }
      } : {})
    };
    const serializedBody = JSON.stringify(body);
    if (Buffer.byteLength(serializedBody, "utf8") > MAXIMUM_REQUEST_BYTES) {
      clearTimeout(timer);
      parentSignal?.removeEventListener("abort", abort);
      return failure("error", "REQUEST_REJECTED", startedAt);
    }
    try {
      const response = await this.config.transport(`${this.config.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.config.apiKey}`, "Content-Type": "application/json" },
        body: serializedBody,
        signal: controller.signal
      });
      if (controller.signal.aborted) return failure("timeout", "PROVIDER_TIMEOUT", startedAt);
      if ([401, 403].includes(response.status)) return failure("configuration_error", "PROVIDER_AUTH_FAILED", startedAt);
      if (response.status === 404) return failure("configuration_error", "MODEL_NOT_AVAILABLE", startedAt);
      if (response.status === 408) return failure("timeout", "PROVIDER_TIMEOUT", startedAt);
      if (response.status === 429) return failure("rate_limited", "PROVIDER_RATE_LIMITED", startedAt);
      if (!response.ok) return failure("unavailable", "PROVIDER_UNAVAILABLE", startedAt);
      let envelope: ArkEnvelope;
      try { envelope = await response.json() as ArkEnvelope; } catch {
        return failure("invalid_output", "INVALID_PROVIDER_RESPONSE", startedAt);
      }
      const content = envelope.choices?.[0]?.message?.content;
      const providerUsage = usage(envelope, startedAt);
      if (!structured) {
        return typeof content === "string" && content.trim() && content.length <= MAXIMUM_RESPONSE_BYTES
          ? { status: "success", output: content as T, usage: providerUsage }
          : { status: "invalid_output", safeErrorCode: "INVALID_PROVIDER_RESPONSE", usage: providerUsage };
      }
      const parsed = structuredContent(content);
      return parsed === undefined
        ? { status: "invalid_output", safeErrorCode: "INVALID_PROVIDER_RESPONSE", usage: providerUsage }
        : { status: "success", output: parsed as T, usage: providerUsage };
    } catch (error) {
      return failure(controller.signal.aborted || (error instanceof Error && error.name === "AbortError") ? "timeout" : "unavailable", controller.signal.aborted ? "PROVIDER_TIMEOUT" : "PROVIDER_UNAVAILABLE", startedAt);
    } finally {
      clearTimeout(timer);
      parentSignal?.removeEventListener("abort", abort);
    }
  }
}
