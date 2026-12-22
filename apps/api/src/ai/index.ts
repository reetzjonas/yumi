import {
  AISDKError,
  generateText,
  type ModelMessage,
  NoObjectGeneratedError,
  Output,
} from "ai";
import { z } from "zod";
import {
  type AiConfig,
  type AiFeature,
  type AiImageFeature,
  aiImageFeatures,
  readAiConfig,
} from "./config";
import { resolveModel } from "./provider";
import {
  type AiFailure,
  type AiUnavailableReason,
  type AiUsage,
  type AiUsageLogger,
  generationFailure,
  logAiUsage,
  tokenUsage,
} from "./usage";

export type {
  AiConfig,
  AiFeature,
  AiImageFeature,
  AiProvider,
} from "./config";
export {
  AiConfigurationError,
  aiFeatures,
  aiImageFeatures,
  readAiConfig,
} from "./config";
export type {
  AiFailure,
  AiUnavailableReason,
  AiUsage,
  AiUsageEvent,
  AiUsageLogger,
} from "./usage";

export type AiCapability =
  | { readonly available: true; readonly model: string }
  | { readonly available: false; readonly reason: AiUnavailableReason };

export type AiResult<T> =
  | { readonly status: "success"; readonly value: T; readonly usage: AiUsage }
  | { readonly status: "unavailable"; readonly reason: AiUnavailableReason }
  | { readonly status: "error"; readonly failure: AiFailure };

/** An image edit: `mask` (same size as `image`) is white where the model may paint. */
export type AiImageEdit = {
  readonly prompt: string;
  readonly image: Uint8Array;
  readonly mask: Uint8Array;
};

const OPENROUTER_URL = "https://openrouter.ai/api/v1";
const imageResponseSchema = z.object({
  data: z.array(z.object({ b64_json: z.string() })).min(1),
});

const pngDataUrl = (png: Uint8Array) =>
  `data:image/png;base64,${Buffer.from(png).toString("base64")}`;

export function createAi(
  config: AiConfig = readAiConfig(),
  logUsage: AiUsageLogger = logAiUsage,
) {
  function capability(feature: AiFeature | AiImageFeature): AiCapability {
    if (!config.enabled) return { available: false, reason: "disabled" };
    const settings = config.features[feature];
    if (!settings.enabled)
      return { available: false, reason: "feature-disabled" };
    if (
      config.provider !== "openrouter" &&
      (aiImageFeatures as readonly string[]).includes(feature)
    )
      return { available: false, reason: "unsupported-provider" };
    if (config.provider !== "ollama" && !config.apiKey)
      return { available: false, reason: "missing-api-key" };
    if (!settings.model) return { available: false, reason: "missing-model" };
    return { available: true, model: settings.model };
  }

  async function generateStructured<T>(
    feature: AiFeature,
    schema: z.ZodType<T>,
    prompt: string | readonly ModelMessage[],
  ): Promise<AiResult<T>> {
    const started = performance.now();
    const callId = crypto.randomUUID();
    const available = capability(feature);
    const baseEvent = {
      event: "ai.generate",
      callId,
      feature,
      provider: config.provider,
      model: config.features[feature].model ?? null,
    } as const;
    if (!available.available) {
      logUsage({
        ...baseEvent,
        durationMs: performance.now() - started,
        status: "unavailable",
        usage: tokenUsage(),
        unavailableReason: available.reason,
      });
      return { status: "unavailable", reason: available.reason };
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
    let usage = tokenUsage();
    try {
      const generated = await generateText({
        model: resolveModel(config, available.model),
        output: Output.object({ schema }),
        prompt: typeof prompt === "string" ? prompt : [...prompt],
        allowSystemInMessages: true,
        maxRetries: config.maxRetries,
        abortSignal: controller.signal,
        experimental_include: { requestBody: false, responseBody: false },
      });
      usage = tokenUsage(generated.totalUsage);
      const value = generated.output;
      logUsage({
        ...baseEvent,
        durationMs: performance.now() - started,
        status: "success",
        usage,
      });
      return { status: "success", value, usage };
    } catch (error) {
      const failure = generationFailure(error, controller.signal.aborted);
      logUsage({
        ...baseEvent,
        durationMs: performance.now() - started,
        status: "error",
        usage: NoObjectGeneratedError.isInstance(error)
          ? tokenUsage(error.usage)
          : usage,
        failure,
      });
      if (
        error instanceof Error &&
        (AISDKError.isInstance(error) || controller.signal.aborted)
      ) {
        return { status: "error", failure };
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Edits an image through OpenRouter's Image API. The mask travels as a
   * provider option keyed by the model's author (FLUX 3.1 reads it there);
   * models without mask support get the prompt and the image only.
   */
  async function editImage(
    feature: AiImageFeature,
    { prompt, image, mask }: AiImageEdit,
  ): Promise<AiResult<Uint8Array>> {
    const started = performance.now();
    const available = capability(feature);
    const baseEvent = {
      event: "ai.generate",
      callId: crypto.randomUUID(),
      feature,
      provider: config.provider,
      model: config.features[feature].model ?? null,
      usage: tokenUsage(),
    } as const;
    if (!available.available) {
      logUsage({
        ...baseEvent,
        durationMs: performance.now() - started,
        status: "unavailable",
        unavailableReason: available.reason,
      });
      return { status: "unavailable", reason: available.reason };
    }
    const fail = (failure: AiFailure): AiResult<Uint8Array> => {
      logUsage({
        ...baseEvent,
        durationMs: performance.now() - started,
        status: "error",
        failure,
      });
      return { status: "error", failure };
    };
    const author = available.model.split("/")[0] ?? available.model;
    let response: Response;
    try {
      response = await fetch(`${config.baseURL ?? OPENROUTER_URL}/images`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${config.apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: available.model,
          prompt,
          input_references: [
            { type: "image_url", image_url: { url: pngDataUrl(image) } },
          ],
          aspect_ratio: "auto",
          resolution: "1K",
          quality: "low",
          response_format: "b64_json",
          provider: { options: { [author]: { mask: pngDataUrl(mask) } } },
        }),
        signal: AbortSignal.timeout(config.timeoutMs),
      });
    } catch (error) {
      const timedOut =
        error instanceof DOMException && error.name === "TimeoutError";
      return fail({
        reason: timedOut ? "timeout" : "provider-error",
        statusCode: null,
        retryable: true,
        retriesExhausted: false,
      });
    }
    if (!response.ok)
      return fail({
        reason: "provider-error",
        statusCode: response.status,
        retryable: response.status === 429 || response.status >= 500,
        retriesExhausted: false,
      });
    const parsed = imageResponseSchema.safeParse(
      await response.json().catch(() => null),
    );
    if (!parsed.success)
      return fail({
        reason: "invalid-output",
        statusCode: response.status,
        retryable: false,
        retriesExhausted: false,
      });
    logUsage({
      ...baseEvent,
      durationMs: performance.now() - started,
      status: "success",
    });
    return {
      status: "success",
      value: Buffer.from(parsed.data.data[0]?.b64_json ?? "", "base64"),
      usage: tokenUsage(),
    };
  }

  return { capability, generateStructured, editImage } as const;
}

export const ai = createAi();
