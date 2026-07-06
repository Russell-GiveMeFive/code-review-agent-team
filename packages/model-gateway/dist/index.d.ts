import type { ModelCallMetric } from "@mcodefine/issue-schema";
export type ChatMessage = {
    role: "system" | "user" | "assistant";
    content: string;
};
export type ModelInvokeRequest = {
    provider: string;
    model: string;
    messages: ChatMessage[];
    temperature?: number;
    maxOutputTokens?: number;
    responseFormat?: "text" | "json";
    metadata: {
        runId: string;
        agentRole: string;
        nodeName: string;
    };
};
export type ModelInvokeResponse = {
    content: string;
    metric: ModelCallMetric;
};
export interface ModelProvider {
    name: string;
    invoke(request: ModelInvokeRequest): Promise<ModelInvokeResponse>;
}
export declare class ModelGateway {
    private readonly providers;
    register(provider: ModelProvider): void;
    invoke(request: ModelInvokeRequest): Promise<ModelInvokeResponse>;
}
export declare class MockProvider implements ModelProvider {
    name: string;
    invoke(request: ModelInvokeRequest): Promise<ModelInvokeResponse>;
}
export declare class OpenAICompatibleProvider implements ModelProvider {
    readonly name: string;
    private readonly options;
    constructor(name: string, options: {
        baseUrl: string;
        apiKeyEnv?: string;
        requireApiKey?: boolean;
    });
    invoke(request: ModelInvokeRequest): Promise<ModelInvokeResponse>;
}
export declare function createDefaultModelGateway(): ModelGateway;
