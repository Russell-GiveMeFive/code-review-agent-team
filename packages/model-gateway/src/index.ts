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
    // 故意生成一个低置信度 issue 用来验证 Judge Engine 的 rubric 过滤
    issues.push({
      title: "可能存在变量命名不够规范",
      severity: "nit",
      category: "style",
      file: "unknown",
      description: "diff 中的变量命名可以更精确一些。",
      risk: "低影响。",
      suggestion: "建议 code owner 复核命名习惯。",
      confidence: 0.35,
      evidence: ["mock provider low-confidence probe"],
    });
  }
  if (agentRole === "dfx_reviewer") {
    if (/console\.log|print\(|println!|fmt\.Println/i.test(prompt)) {
      issues.push({
        title: "生产代码中出现临时调试输出，缺少结构化日志",
        severity: "medium",
        category: "dfx",
        file: "unknown",
        description: "diff 中出现 console.log / print 等直接输出，没有走结构化 logger。",
        risk: "Observability 缺口：日志无法被采集、过滤、告警，事故时难以定位；同时会污染生产日志噪音。",
        suggestion: "改用项目统一的 logger（如 pino/winston/slog），带 level 和结构化字段；调试输出应在提交前删除。",
        confidence: 0.72,
        evidence: ["mock provider · dfx observability lens"],
      });
    }
    if (/try\s*\{|catch\s*\(|throw\s+new/i.test(prompt) || /await\s+fetch|http\.|axios|request\(/i.test(prompt)) {
      issues.push({
        title: "外部调用/异常路径缺少超时、重试或降级策略",
        severity: "high",
        category: "dfx",
        file: "unknown",
        description: "diff 中涉及网络调用或异常处理，但未见明确的 timeout / retry / fallback / circuit breaker 配置。",
        risk: "Reliability 缺口：外部依赖抖动时会级联放大，可能拖垮上游；缺少幂等设计还会导致重复副作用。",
        suggestion: "为外部调用显式设置 timeout；对幂等操作补充有界重试（指数退避 + jitter）；关键路径提供降级返回。",
        confidence: 0.66,
        evidence: ["mock provider · dfx reliability lens"],
      });
    }
    if (/magic|const\s+\w+\s*=\s*\d{2,}|\b(3600|86400|1000|4096|8192)\b/i.test(prompt)) {
      issues.push({
        title: "存在 magic number，缺少命名常量或配置化",
        severity: "low",
        category: "dfx",
        file: "unknown",
        description: "代码中出现了未命名的数字常量（如超时时长、缓冲区大小），语义不明确。",
        risk: "Maintainability 缺口：后续调整需在多处搜索替换，容易漏改；配置化缺失导致灰度/回滚困难。",
        suggestion: "抽取为具名常量或运行时配置项（env / feature flag），并在命名中体现单位（如 `TIMEOUT_MS`）。",
        confidence: 0.55,
        evidence: ["mock provider · dfx maintainability lens"],
      });
    }
    if (/process\.env|config\.|getenv|os\.environ/i.test(prompt) && !/default|fallback|\|\|\s*['"]/i.test(prompt)) {
      issues.push({
        title: "配置读取缺少默认值或校验",
        severity: "medium",
        category: "dfx",
        file: "unknown",
        description: "读取配置/环境变量时未见 default 或类型校验。",
        risk: "Operability 缺口：配置缺失时服务会在运行时才发现，无法快速回滚；类型错误可能在生产才暴露。",
        suggestion: "启动时集中校验配置（如 zod schema），提供合理默认值，并在健康检查中暴露关键配置状态。",
        confidence: 0.62,
        evidence: ["mock provider · dfx operability lens"],
      });
    }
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
