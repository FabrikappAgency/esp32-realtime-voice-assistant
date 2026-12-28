import { AudioConfig, AudioManager } from "./audio";
import { convertAudioToPCM16, createStreamFromWebsocket } from "./utils";
import { buildRealtimeHeaders, buildRealtimeUrl, getProviderConfig, ProviderConfig } from "./providers";
import WebSocket from "ws";

const DEFAULT_AUDIO_CONFIG: AudioConfig = {
    sampleRate: 44100,  // ESP32 default sample rate
    channels: 1,        // Mono audio
    bitDepth: 16        // 16-bit PCM
};

class OpenAIWebSocketConnection {
    ws?: WebSocket;
    url: string;
    apiKey?: string;
    model: string;
    audioConfig: AudioConfig;
    provider: ProviderConfig;
    private isRecording: boolean = true;
    private audioManager: AudioManager;

    constructor(params: {
        url?: string;
        apiKey?: string;
        model?: string;
        audioConfig?: AudioConfig;
        audioManager: AudioManager;
    }) {
        const provider = getProviderConfig();
        this.provider = {
            ...provider,
            realtimeUrl: params.url ?? provider.realtimeUrl,
            realtimeModel: params.model ?? provider.realtimeModel,
        };
        this.url = this.provider.realtimeUrl;
        this.model = this.provider.realtimeModel;
        this.apiKey = params.apiKey ?? this.provider.apiKey;
        this.audioConfig = params.audioConfig ?? DEFAULT_AUDIO_CONFIG;
        this.audioManager = params.audioManager;
    }

    async connect() {
        const headers = buildRealtimeHeaders(this.provider, this.apiKey);
        const finalUrl = buildRealtimeUrl(this.provider, this.url, this.model);
        this.ws = new WebSocket(finalUrl, { headers });
        await new Promise<void>((resolve, reject) => {
            if (!this.ws) {
                reject(new Error("WebSocket was not initialized"));
                return;
            }

            const timeout = setTimeout(() => {
                reject(new Error("Connection timed out after 10 seconds."));
            }, 10000);

            const onOpen = () => {
                clearTimeout(timeout);
                resolve();
            };

            const onError = (error: Error) => {
                clearTimeout(timeout);
                reject(error);
            };

            if (this.ws.readyState === WebSocket.OPEN) {
                onOpen();
            } else {
                this.ws.once("open", onOpen);
                this.ws.once("error", onError);
            }
        });
    }

    sendEvent(event: Record<string, unknown>) {
        const formattedEvent = JSON.stringify(event);
        if (this.ws === undefined) {
            throw new Error("Socket connection is not active, call .connect() first");
        }
        this.ws?.send(formattedEvent);
    }

    async *eventStream() {
        if (!this.ws) {
            throw new Error("Socket connection is not active, call .connect() first");
        }
        yield* createStreamFromWebsocket(this.ws);
    }


    handleButtonState(buttonState: boolean) {
        this.isRecording = buttonState;
        if (buttonState) {
            console.log('Started recording');
            // Optionally send a start recording event to OpenAI
            // this.sendEvent({
            //     type: "session.update",
            //     session: {
            //         recording_started: true
            //     }
            // });
        } else {
            console.log('Stopped recording');
            // Send end of audio stream marker
            // this.sendEvent({
            //   type: "input_audio_buffer.commit"
            // });
        }
    }

    handleIncomingAudio(data: Buffer) {
        this.audioManager.handleAudioBuffer(data);
    }
}

export { OpenAIWebSocketConnection };