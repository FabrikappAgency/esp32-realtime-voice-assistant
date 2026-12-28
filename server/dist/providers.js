"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getProviderConfig = getProviderConfig;
exports.buildRealtimeHeaders = buildRealtimeHeaders;
exports.buildRealtimeUrl = buildRealtimeUrl;
exports.buildChatClientOptions = buildChatClientOptions;
require("dotenv/config");
const PRESETS = {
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
const PROVIDER_ALIASES = {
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
function readEnv(...names) {
    var _a;
    for (const name of names) {
        const value = (_a = process.env[name]) === null || _a === void 0 ? void 0 : _a.trim();
        if (value)
            return value;
    }
    return undefined;
}
function parseJsonRecord(value, envName) {
    if (!value)
        return {};
    let parsed;
    try {
        parsed = JSON.parse(value);
    }
    catch (_a) {
        throw new Error(`${envName} must be a valid JSON object, e.g. {"x-api-key":"..."}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`${envName} must be a JSON object`);
    }
    const result = {};
    for (const [key, raw] of Object.entries(parsed)) {
        if (raw === null || raw === undefined)
            continue;
        result[key] = String(raw);
    }
    return result;
}
function normalizeEndpoint(value) {
    const trimmed = value.replace(/\/+$/, "");
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}
function endpointToWebSocket(endpoint) {
    const url = new URL(endpoint);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    return url.toString().replace(/\/$/, "");
}
function deriveRealtimeUrl(baseURL) {
    const url = new URL(baseURL);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    const pathname = url.pathname.replace(/\/+$/, "");
    url.pathname = pathname.endsWith("/realtime") ? pathname : `${pathname}/realtime`;
    return url.toString();
}
function parseProtocol(value, fallback) {
    if (!value)
        return fallback;
    const normalized = value.trim().toLowerCase();
    if (normalized === "qwen-omni" || normalized === "qwen" || normalized === "dashscope")
        return "qwen-omni";
    if (normalized === "openai-ga" || normalized === "openai" || normalized === "ga")
        return "openai-ga";
    return fallback;
}
function resolveProviderConfig() {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p;
    const rawProvider = ((_a = readEnv("AI_PROVIDER")) !== null && _a !== void 0 ? _a : (readEnv("AZURE_OPENAI_ENDPOINT") ? "azure" : "openai")).toLowerCase();
    const provider = (_b = PROVIDER_ALIASES[rawProvider]) !== null && _b !== void 0 ? _b : rawProvider;
    const preset = (_c = PRESETS[provider]) !== null && _c !== void 0 ? _c : PRESETS.custom;
    const query = Object.assign(Object.assign({}, ((_d = preset.query) !== null && _d !== void 0 ? _d : {})), parseJsonRecord(readEnv("AI_EXTRA_QUERY", "OPENAI_EXTRA_QUERY"), "AI_EXTRA_QUERY"));
    const headers = Object.assign({}, parseJsonRecord(readEnv("AI_EXTRA_HEADERS", "OPENAI_EXTRA_HEADERS"), "AI_EXTRA_HEADERS"));
    let apiKey = readEnv("AI_API_KEY");
    let baseURL = readEnv("AI_BASE_URL", "OPENAI_BASE_URL");
    let realtimeUrl = readEnv("AI_REALTIME_URL", "OPENAI_REALTIME_URL");
    let realtimeModel = readEnv("AI_REALTIME_MODEL", "OPENAI_REALTIME_MODEL");
    let chatModel = readEnv("AI_AUDIO_MODEL", "AI_CHAT_MODEL", "OPENAI_AUDIO_MODEL");
    let realtimeModelParam;
    if (provider === "azure") {
        const endpoint = (_e = readEnv("AZURE_OPENAI_ENDPOINT", "AZURE_OPENAI_BASE_URL")) !== null && _e !== void 0 ? _e : baseURL;
        if (!endpoint) {
            throw new Error("AZURE_OPENAI_ENDPOINT is required when AI_PROVIDER=azure");
        }
        const normalizedEndpoint = normalizeEndpoint(endpoint);
        const deployment = readEnv("AZURE_OPENAI_DEPLOYMENT", "AZURE_OPENAI_REALTIME_DEPLOYMENT");
        const apiVersion = readEnv("AZURE_OPENAI_API_VERSION");
        apiKey !== null && apiKey !== void 0 ? apiKey : (apiKey = readEnv("AZURE_OPENAI_API_KEY"));
        if (deployment && apiVersion) {
            baseURL !== null && baseURL !== void 0 ? baseURL : (baseURL = `${normalizedEndpoint}/openai/deployments/${deployment}`);
            realtimeUrl !== null && realtimeUrl !== void 0 ? realtimeUrl : (realtimeUrl = `${endpointToWebSocket(normalizedEndpoint)}/openai/realtime`);
            (_f = query["api-version"]) !== null && _f !== void 0 ? _f : (query["api-version"] = apiVersion);
            realtimeModelParam = "deployment";
            realtimeModel !== null && realtimeModel !== void 0 ? realtimeModel : (realtimeModel = deployment);
            chatModel !== null && chatModel !== void 0 ? chatModel : (chatModel = deployment);
        }
        else {
            baseURL !== null && baseURL !== void 0 ? baseURL : (baseURL = `${normalizedEndpoint}/openai/v1`);
            realtimeUrl !== null && realtimeUrl !== void 0 ? realtimeUrl : (realtimeUrl = `${endpointToWebSocket(normalizedEndpoint)}/openai/v1/realtime`);
            realtimeModelParam = "model";
            realtimeModel !== null && realtimeModel !== void 0 ? realtimeModel : (realtimeModel = deployment);
            chatModel !== null && chatModel !== void 0 ? chatModel : (chatModel = deployment);
        }
        baseURL !== null && baseURL !== void 0 ? baseURL : (baseURL = `${normalizedEndpoint}/openai/v1`);
    }
    else if (provider === "qwen") {
        apiKey !== null && apiKey !== void 0 ? apiKey : (apiKey = readEnv("DASHSCOPE_API_KEY", "QWEN_API_KEY"));
        baseURL !== null && baseURL !== void 0 ? baseURL : (baseURL = readEnv("DASHSCOPE_BASE_URL"));
        const workspaceId = readEnv("QWEN_REALTIME_WORKSPACE_ID", "DASHSCOPE_WORKSPACE_ID");
        if (workspaceId && !realtimeUrl) {
            const region = (_g = readEnv("QWEN_REALTIME_REGION")) !== null && _g !== void 0 ? _g : "cn-beijing";
            realtimeUrl = `wss://${workspaceId}.${region}.maas.aliyuncs.com/api-ws/v1/realtime`;
            realtimeModel !== null && realtimeModel !== void 0 ? realtimeModel : (realtimeModel = "qwen3.8-omni-flash-realtime");
        }
    }
    apiKey !== null && apiKey !== void 0 ? apiKey : (apiKey = (_h = readEnv("OPENAI_API_KEY")) !== null && _h !== void 0 ? _h : "");
    baseURL !== null && baseURL !== void 0 ? baseURL : (baseURL = preset.baseURL);
    if (!realtimeUrl) {
        realtimeUrl = preset.realtimeUrl || deriveRealtimeUrl(baseURL);
    }
    realtimeModel !== null && realtimeModel !== void 0 ? realtimeModel : (realtimeModel = preset.realtimeModel);
    chatModel !== null && chatModel !== void 0 ? chatModel : (chatModel = preset.chatModel);
    if (realtimeModelParam === undefined) {
        realtimeModelParam = (_j = preset.realtimeModelParam) !== null && _j !== void 0 ? _j : "model";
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
        voice: (_k = readEnv("AI_REALTIME_VOICE", "AI_VOICE", "OPENAI_REALTIME_VOICE")) !== null && _k !== void 0 ? _k : preset.realtimeVoice,
        chatVoice: (_l = readEnv("AI_AUDIO_VOICE", "AI_VOICE", "OPENAI_AUDIO_VOICE")) !== null && _l !== void 0 ? _l : preset.chatVoice,
        transcriptionModel: (_m = readEnv("AI_TRANSCRIPTION_MODEL", "OPENAI_REALTIME_TRANSCRIPTION_MODEL")) !== null && _m !== void 0 ? _m : preset.transcriptionModel,
        inputSampleRate: (_o = preset.inputSampleRate) !== null && _o !== void 0 ? _o : 24000,
        outputSampleRate: 24000,
        authHeader: (_p = readEnv("AI_AUTH_HEADER")) !== null && _p !== void 0 ? _p : preset.authHeader,
        authScheme: process.env.AI_AUTH_SCHEME !== undefined ? process.env.AI_AUTH_SCHEME : preset.authScheme,
        headers,
        query,
        safetyIdentifier: readEnv("AI_SAFETY_IDENTIFIER", "OPENAI_SAFETY_IDENTIFIER"),
        chatModel,
    };
}
let cachedConfig;
function getProviderConfig() {
    cachedConfig !== null && cachedConfig !== void 0 ? cachedConfig : (cachedConfig = resolveProviderConfig());
    return cachedConfig;
}
function buildRealtimeHeaders(config) {
    const headers = Object.assign({}, config.headers);
    if (config.apiKey && !headers[config.authHeader]) {
        headers[config.authHeader] = config.authScheme ? `${config.authScheme} ${config.apiKey}` : config.apiKey;
    }
    if (config.safetyIdentifier && !headers["OpenAI-Safety-Identifier"]) {
        headers["OpenAI-Safety-Identifier"] = config.safetyIdentifier;
    }
    return headers;
}
function buildRealtimeUrl(config, urlOverride, modelOverride) {
    const finalUrl = new URL(urlOverride !== null && urlOverride !== void 0 ? urlOverride : config.realtimeUrl);
    for (const [key, value] of Object.entries(config.query)) {
        if (!finalUrl.searchParams.has(key)) {
            finalUrl.searchParams.set(key, value);
        }
    }
    const modelParam = config.realtimeModelParam;
    if (modelParam) {
        finalUrl.searchParams.set(modelParam, modelOverride !== null && modelOverride !== void 0 ? modelOverride : config.realtimeModel);
    }
    return finalUrl.toString();
}
function buildChatClientOptions(config) {
    const defaultHeaders = Object.assign({}, config.headers);
    if (config.apiKey && config.authHeader.toLowerCase() !== "authorization") {
        defaultHeaders[config.authHeader] = config.authScheme ? `${config.authScheme} ${config.apiKey}` : config.apiKey;
    }
    return {
        apiKey: config.apiKey || "missing-api-key",
        baseURL: config.baseURL,
        defaultHeaders: Object.keys(defaultHeaders).length ? defaultHeaders : undefined,
        defaultQuery: Object.keys(config.query).length ? config.query : undefined,
    };
}
