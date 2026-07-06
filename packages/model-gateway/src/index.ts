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

export class ModelGateway {
  private readonly providers = new Map<string, ModelProvider>();

  register(provider: ModelProvider): void {
    this.providers.set(provider.name, provider);
  }

  async invoke(request: ModelInvokeRequest): Promise<ModelInvokeResponse> {
    const provider = this.providers.get(request.provider);
    if (!provider) {
      throw new Error(`未注册模型 provider：${request.provider}`);
    }
    return provider.invoke(request);
  }
}

export class MockProvider implements ModelProvider {
  name = "mock";

  async invoke(request: ModelInvokeRequest): Promise<ModelInvokeResponse> {
    const started = Date.now();
    const prompt = request.messages.map((message) => message.content).join("\n");
    const content = JSON.stringify({
      issues: buildMockIssues(prompt, request.metadata.agentRole),
    });

    return {
      content,
      metric: {
        provider: request.provider,
        model: request.model,
        agentRole: request.metadata.agentRole,
        inputTokens: Math.ceil(prompt.length / 4),
        outputTokens: Math.ceil(content.length / 4),
        cost: 0,
        latencyMs: Date.now() - started,
        status: "success",
      },
    };
  }
}

export class OpenAICompatibleProvider implements ModelProvider {
  constructor(
    public readonly name: string,
    private readonly options: {
      baseUrl: string;
      apiKeyEnv?: string;
      requireApiKey?: boolean;
    },
  ) {}

  async invoke(request: ModelInvokeRequest): Promise<ModelInvokeResponse> {
    const apiKey = this.options.apiKeyEnv ? process.env[this.options.apiKeyEnv] : undefined;
    if (this.options.requireApiKey !== false && this.options.apiKeyEnv && !apiKey) {
      throw new Error(`缺少环境变量 ${this.options.apiKeyEnv}`);
    }

    const started = Date.now();
    const response = await fetch(`${this.options.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: request.model,
        messages: request.messages,
        temperature: request.temperature ?? 0.1,
        max_tokens: request.maxOutputTokens,
        response_format: request.responseFormat === "json" ? { type: "json_object" } : undefined,
      }),
    });

    if (!response.ok) {
      throw new Error(`${this.name} 调用失败：${response.status} ${await response.text()}`);
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const content = json.choices?.[0]?.message?.content ?? "";

    return {
      content,
      metric: {
        provider: request.provider,
        model: request.model,
        agentRole: request.metadata.agentRole,
        inputTokens: json.usage?.prompt_tokens ?? 0,
        outputTokens: json.usage?.completion_tokens ?? 0,
        cost: 0,
        latencyMs: Date.now() - started,
        status: "success",
      },
    };
  }
}

function buildMockIssues(prompt: string, agentRole: string): unknown[] {
  const issues = [];
  if (agentRole === "security_reviewer" && /token|password|secret|auth|permission/i.test(prompt)) {
    issues.push({
      title: "疑似敏感凭证或权限相关变更需要人工复核",
      severity: "high",
      category: "security",
      file: "unknown",
      description: "diff 中出现了 token/password/auth/permission 等安全敏感关键词。",
      risk: "权限或凭证相关逻辑变更可能引入越权、泄漏或认证绕过风险。",
      suggestion: "请确认没有硬编码 secret，并补充权限边界和异常路径测试。",
      confidence: 0.72,
      evidence: ["mock provider keyword scan"],
    });
  }
  if (agentRole === "test_reviewer" && !/test|spec|assert|expect/i.test(prompt)) {
    issues.push({
      title: "当前变更没有明显测试上下文",
      severity: "medium",
      category: "test",
      file: "unknown",
      description: "diff 和上下文中没有发现 test/spec/assert/expect 等测试信号。",
      risk: "缺少测试会让回归风险更难被提前发现。",
      suggestion: "为主要行为路径和边界条件补充单元测试或集成测试。",
      confidence: 0.62,
      evidence: ["mock provider keyword scan"],
    });
  }
  if (agentRole === "bug_reviewer" && /TODO|FIXME|null|undefined|any/i.test(prompt)) {
    issues.push({
      title: "疑似存在未收敛的边界条件或类型风险",
      severity: "medium",
      category: "bug",
      file: "unknown",
      description: "diff 中出现 TODO/FIXME/null/undefined/any 等风险信号。",
      risk: "这些信号可能意味着逻辑尚未完成、空值路径未处理或类型约束不足。",
      suggestion: "请补齐空值保护、类型约束，并确认 TODO/FIXME 是否应在提交前解决。",
      confidence: 0.58,
      evidence: ["mock provider keyword scan"],
    });
  }
  return issues;
}

export function createDefaultModelGateway(): ModelGateway {
  const gateway = new ModelGateway();
  gateway.register(new MockProvider());
  gateway.register(
    new OpenAICompatibleProvider("openai", {
      baseUrl: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1",
      apiKeyEnv: "OPENAI_API_KEY",
      requireApiKey: true,
    }),
  );
  gateway.register(
    new OpenAICompatibleProvider("openrouter", {
      baseUrl: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
      apiKeyEnv: "OPENROUTER_API_KEY",
      requireApiKey: true,
    }),
  );
  gateway.register(
    new OpenAICompatibleProvider("ollama", {
      baseUrl: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1",
      apiKeyEnv: "OLLAMA_API_KEY",
      requireApiKey: false,
    }),
  );
  return gateway;
}
