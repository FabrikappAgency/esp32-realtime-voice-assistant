import "dotenv/config";

export type RealtimeProtocol = "openai-ga" | "qwen-omni";

export interface ProviderConfig {
    provider: string;
    apiKey: string;
    baseURL: string;
    realtimeUrl: string;
    realtimeModel: string;
    realtimeModelParam: string | null;
    realtimeProtocol: RealtimeProtocol;
    voice: string;
    chatVoice: string;
    transcriptionModel: string;
    inputSampleRate: number;
    outputSampleRate: number;
    authHeader: string;
    authScheme: string;
    headers: Record<string, string>;
    query: Record<string, string>;
    safetyIdentifier?: string;
    chatModel: string;
}

interface ProviderPreset {
    baseURL: string;
    realtimeUrl: string;
    realtimeModel: string;
    chatModel: string;
    realtimeVoice: string;
    chatVoice: string;
    transcriptionModel: string;
    realtimeProtocol: RealtimeProtocol;
    authHeader: string;
    authScheme: string;
    realtimeModelParam?: string;
    query?: Record<string, string>;
    inputSampleRate?: number;
}

const PRESETS: Record<string, ProviderPreset> = {
    openai: {
        baseURL: "https://api.openai.com/v1",
        realtimeUrl: "wss://api.openai.com/v1/realtime",
        realtimeModel: "gpt-realtime-2.1",
        chatModel: "gpt-audio-1.5",
        realtimeVoice: "marin",
        chatVoice: "marin",
        transcriptionModel: "gpt-transcribe",
        realtimeProtocol: "openai-ga",
        authHeader: "Authorization",
        authScheme: "Bearer",
    },
    qwen: {
        baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
        realtimeUrl: "wss://dashscope.aliyuncs.com/api-ws/v1/realtime",
        realtimeModel: "qwen3.5-omni-flash-realtime",
        chatModel: "qwen-omni-turbo",
        realtimeVoice: "Tina",
        chatVoice: "Cherry",
        transcriptionModel: "qwen3-asr-flash-realtime",
        realtimeProtocol: "qwen-omni",
        authHeader: "Authorization",
        authScheme: "Bearer",
        inputSampleRate: 16000,
    },
    azure: {
        baseURL: "",
        realtimeUrl: "",
        realtimeModel: "gpt-realtime",
        chatModel: "gpt-audio",
        realtimeVoice: "marin",
        chatVoice: "marin",
        transcriptionModel: "gpt-transcribe",
        realtimeProtocol: "openai-ga",
        authHeader: "api-key",
        authScheme: "",
        realtimeModelParam: "model",
    },
    custom: {
        baseURL: "https://api.openai.com/v1",
        realtimeUrl: "",
        realtimeModel: "gpt-realtime-2.1",
        chatModel: "gpt-audio-1.5",
        realtimeVoice: "marin",
        chatVoice: "marin",
        transcriptionModel: "gpt-transcribe",
        realtimeProtocol: "openai-ga",
        authHeader: "Authorization",
        authScheme: "Bearer",
    },
};

const PROVIDER_ALIASES: Record<string, string> = {
    dashscope: "qwen",
    aliyun: "qwen",
    alibaba: "qwen",
    "openai-compatible": "custom",
    compatible: "custom",
    openrouter: "custom",
    deepseek: "custom",
    ollama: "custom",
    vllm: "custom",
};

function readEnv(...names: string[]): string | undefined {
    for (const name of names) {
        const value = process.env[name]?.trim();
        if (value) return value;
    }
    return undefined;
}

function parseJsonRecord(value: string | undefined, envName: string): Record<string, string> {
    if (!value) return {};
    let parsed: unknown;
    try {
        parsed = JSON.parse(value);
    } catch {
        throw new Error(`${envName} must be a valid JSON object, e.g. {"x-api-key":"..."}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`${envName} must be a JSON object`);
    }
    const result: Record<string, string> = {};
    for (const [key, raw] of Object.entries(parsed as Record<string, unknown>)) {
        if (raw === null || raw === undefined) continue;
        result[key] = String(raw);
    }
    return result;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
    if (!value) return fallback;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeEndpoint(value: string): string {
    const trimmed = value.replace(/\/+$/, "");
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function endpointToWebSocket(endpoint: string): string {
    const url = new URL(endpoint);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    return url.toString().replace(/\/$/, "");
}

function deriveRealtimeUrl(baseURL: string): string {
    const url = new URL(baseURL);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const pathname = url.pathname.replace(/\/+$/, "");
    url.pathname = pathname.endsWith("/realtime") ? pathname : `${pathname}/realtime`;
    return url.toString();
}

function parseProtocol(value: string | undefined, fallback: RealtimeProtocol): RealtimeProtocol {
    if (!value) return fallback;
    const normalized = value.trim().toLowerCase();
    if (normalized === "qwen-omni" || normalized === "qwen" || normalized === "dashscope") return "qwen-omni";
    if (normalized === "openai-ga" || normalized === "openai" || normalized === "ga") return "openai-ga";
    return fallback;
}

function resolveProviderConfig(): ProviderConfig {
    const rawProvider = (readEnv("AI_PROVIDER") ?? (readEnv("AZURE_OPENAI_ENDPOINT") ? "azure" : "openai")).toLowerCase();
    const provider = PROVIDER_ALIASES[rawProvider] ?? rawProvider;
    const preset = PRESETS[provider] ?? PRESETS.custom;

    const query: Record<string, string> = {
        ...(preset.query ?? {}),
        ...parseJsonRecord(readEnv("AI_EXTRA_QUERY", "OPENAI_EXTRA_QUERY"), "AI_EXTRA_QUERY"),
    };
    const headers: Record<string, string> = {
        ...parseJsonRecord(readEnv("AI_EXTRA_HEADERS", "OPENAI_EXTRA_HEADERS"), "AI_EXTRA_HEADERS"),
    };

    let apiKey = readEnv("AI_API_KEY");
    let baseURL = readEnv("AI_BASE_URL", "OPENAI_BASE_URL");
    let realtimeUrl = readEnv("AI_REALTIME_URL", "OPENAI_REALTIME_URL");
    let realtimeModel = readEnv("AI_REALTIME_MODEL", "OPENAI_REALTIME_MODEL");
    let chatModel = readEnv("AI_AUDIO_MODEL", "AI_CHAT_MODEL", "OPENAI_AUDIO_MODEL");
    let realtimeModelParam: string | null | undefined;

    if (provider === "azure") {
        const endpoint = readEnv("AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_BASE_URL") ?? baseURL;
        if (!endpoint) {
            throw new Error("AZURE_OPENAI_ENDPOINT is required when AI_PROVIDER=azure");
        }
        const normalizedEndpoint = normalizeEndpoint(endpoint);
        const deployment = readEnv("AZURE_OPENAI_DEPLOYMENT", "AZURE_OPENAI_REALTIME_DEPLOYMENT");
        const apiVersion = readEnv("AZURE_OPENAI_API_VERSION");
        apiKey ??= readEnv("AZURE_OPENAI_API_KEY");

        if (deployment && apiVersion) {
            baseURL ??= `${normalizedEndpoint}/openai/deployments/${deployment}`;
            realtimeUrl ??= `${endpointToWebSocket(normalizedEndpoint)}/openai/realtime`;
            query["api-version"] ??= apiVersion;
            realtimeModelParam = "deployment";
            realtimeModel ??= deployment;
            chatModel ??= deployment;
        } else {
            baseURL ??= `${normalizedEndpoint}/openai/v1`;
            realtimeUrl ??= `${endpointToWebSocket(normalizedEndpoint)}/openai/v1/realtime`;
            realtimeModelParam = "model";
            realtimeModel ??= deployment;
            chatModel ??= deployment;
        }
        baseURL ??= `${normalizedEndpoint}/openai/v1`;
    } else if (provider === "qwen") {
        apiKey ??= readEnv("DASHSCOPE_API_KEY", "QWEN_API_KEY");
        baseURL ??= readEnv("DASHSCOPE_BASE_URL");
        const workspaceId = readEnv("QWEN_REALTIME_WORKSPACE_ID", "DASHSCOPE_WORKSPACE_ID");
        if (workspaceId && !realtimeUrl) {
            const region = readEnv("QWEN_REALTIME_REGION") ?? "cn-beijing";
            realtimeUrl = `wss://${workspaceId}.${region}.maas.aliyuncs.com/api-ws/v1/realtime`;
            realtimeModel ??= "qwen3.8-omni-flash-realtime";
        }
    }

    apiKey ??= readEnv("OPENAI_API_KEY") ?? "";
    baseURL ??= preset.baseURL;
    if (!realtimeUrl) {
        realtimeUrl = preset.realtimeUrl || deriveRealtimeUrl(baseURL);
    }
    realtimeModel ??= preset.realtimeModel;
    chatModel ??= preset.chatModel;

    if (realtimeModelParam === undefined) {
        realtimeModelParam = preset.realtimeModelParam ?? "model";
    }
    const modelParamOverride = process.env.AI_REALTIME_MODEL_PARAM;
    if (modelParamOverride !== undefined) {
        realtimeModelParam = modelParamOverride.trim() || null;
    }

    return {
        provider,
        apiKey,
        baseURL,
        realtimeUrl,
        realtimeModel,
        realtimeModelParam,
        realtimeProtocol: parseProtocol(readEnv("AI_REALTIME_PROTOCOL"), preset.realtimeProtocol),
        voice: readEnv("AI_REALTIME_VOICE", "AI_VOICE", "OPENAI_REALTIME_VOICE") ?? preset.realtimeVoice,
        chatVoice: readEnv("AI_AUDIO_VOICE", "AI_VOICE", "OPENAI_AUDIO_VOICE") ?? preset.chatVoice,
        transcriptionModel: readEnv("AI_TRANSCRIPTION_MODEL", "OPENAI_REALTIME_TRANSCRIPTION_MODEL") ?? preset.transcriptionModel,
        inputSampleRate: parsePositiveInt(readEnv("AI_INPUT_SAMPLE_RATE"), preset.inputSampleRate ?? 24000),
        outputSampleRate: parsePositiveInt(readEnv("AI_OUTPUT_SAMPLE_RATE"), 24000),
        authHeader: readEnv("AI_AUTH_HEADER") ?? preset.authHeader,
        authScheme: process.env.AI_AUTH_SCHEME !== undefined ? process.env.AI_AUTH_SCHEME : preset.authScheme,
        headers,
        query,
        safetyIdentifier: readEnv("AI_SAFETY_IDENTIFIER", "OPENAI_SAFETY_IDENTIFIER"),
        chatModel,
    };
}

let cachedConfig: ProviderConfig | undefined;

export function getProviderConfig(): ProviderConfig {
    cachedConfig ??= resolveProviderConfig();
    return cachedConfig;
}

export function buildRealtimeHeaders(config: ProviderConfig, apiKeyOverride?: string, extraHeaders?: Record<string, string>): Record<string, string> {
    const key = apiKeyOverride ?? config.apiKey;
    const headers: Record<string, string> = { ...config.headers, ...extraHeaders };
    if (key && !headers[config.authHeader]) {
        headers[config.authHeader] = config.authScheme ? `${config.authScheme} ${key}` : key;
    }
    if (config.safetyIdentifier && !headers["OpenAI-Safety-Identifier"]) {
        headers["OpenAI-Safety-Identifier"] = config.safetyIdentifier;
    }
    return headers;
}

export function buildRealtimeUrl(config: ProviderConfig, urlOverride?: string, modelOverride?: string): string {
    const finalUrl = new URL(urlOverride ?? config.realtimeUrl);
    for (const [key, value] of Object.entries(config.query)) {
        if (!finalUrl.searchParams.has(key)) {
            finalUrl.searchParams.set(key, value);
        }
    }
    const modelParam = config.realtimeModelParam;
    if (modelParam) {
        finalUrl.searchParams.set(modelParam, modelOverride ?? config.realtimeModel);
    }
    return finalUrl.toString();
}

export function buildSessionUpdate(
    config: Pick<ProviderConfig, "realtimeProtocol">,
    params: {
        model: string;
        voice: string;
        transcriptionModel: string;
        instructions?: string;
        tools: Array<{ name: string; description?: string; parameters?: unknown }>;
        inputSampleRate: number;
        outputSampleRate: number;
    }
): Record<string, unknown> {
    if (config.realtimeProtocol === "qwen-omni") {
        return {
            type: "session.update",
            session: {
                modalities: ["text", "audio"],
                model: params.model,
                voice: params.voice,
                instructions: params.instructions,
                input_audio_transcription: params.transcriptionModel
                    ? { model: params.transcriptionModel }
                    : undefined,
                audio: {
                    input: {
                        format: { type: "pcm", sample_rate: params.inputSampleRate },
                    },
                    output: {
                        format: { type: "pcm", sample_rate: params.outputSampleRate },
                        voice: params.voice,
                    },
                },
                turn_detection: null,
                tools: params.tools.map((tool) => ({
                    type: "function",
                    function: {
                        name: tool.name,
                        description: tool.description,
                        parameters: tool.parameters,
                    },
                })),
                tool_choice: "auto",
            },
        };
    }

    return {
        type: "session.update",
        session: {
            type: "realtime",
            model: params.model,
            output_modalities: ["audio"],
            audio: {
                input: {
                    format: { type: "audio/pcm", rate: params.inputSampleRate },
                    transcription: { model: params.transcriptionModel },
                    turn_detection: null,
                },
                output: {
                    format: { type: "audio/pcm", rate: params.outputSampleRate },
                    voice: params.voice,
                },
            },
            instructions: params.instructions,
            tools: params.tools.map((tool) => ({
                type: "function",
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
            })),
            tool_choice: "auto",
        },
    };
}

export function buildUserAudioEvents(config: Pick<ProviderConfig, "realtimeProtocol">, base64Audio: string): Record<string, unknown>[] {
    if (config.realtimeProtocol === "qwen-omni") {
        return [
            { type: "input_audio_buffer.append", audio: base64Audio },
            { type: "input_audio_buffer.commit" },
        ];
    }
    return [
        {
            type: "conversation.item.create",
            item: {
                type: "message",
                role: "user",
                content: [{
                    type: "input_audio",
                    audio: base64Audio,
                }],
            },
        },
    ];
}

export function buildResponseCreateEvent(): Record<string, unknown> {
    return { type: "response.create" };
}
