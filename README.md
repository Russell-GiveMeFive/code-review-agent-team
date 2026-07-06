# MCodeFine

这是一个基于 **LangGraph Agent Team** 的多模型 Code Review 产品项目。

它的目标不是做一个简单的“LLM 帮我看代码”工具，而是做一个可以嵌入开发者真实工作流的 **AI Code Review Agent Team**：支持 IDE、桌面端、浏览器插件、CLI、Git 平台等多种入口，并允许主 agent 与多个 subagent 使用不同模型协作完成 review。

## 文档

- [PRD](docs/PRD.md)
- [技术设计文档](docs/TECHNICAL_DESIGN.md)

## 产品方向

- 多入口开发者工作流：CLI、IDE 插件、桌面应用、浏览器插件、Git 平台集成。
- LangGraph Agent Team：主调度 agent、上下文 agent、Bug reviewer、安全 reviewer、测试 reviewer、Judge agent 等分工协作。
- 多模型支持：OpenAI、Anthropic、Gemini、DeepSeek、Qwen、OpenRouter、Ollama、LM Studio、企业内部模型 endpoint。
- Review 质量评测：支持模型级、agent 角色级质量评估，包含采纳率、误报率、成本、延迟、定位准确率等指标。
- 隐私优先：支持 diff-only、本地模型、自定义 endpoint、secret 脱敏、企业私有化部署。

## 当前阶段

当前项目处于产品定义与技术架构设计阶段。第一阶段目标是完成 MVP：

- `mcodefine-core`
- `mcodefine-cli`
- VSCode 插件
- 基础桌面端
- LangGraph review runtime
- 多模型 provider adapter
- 本地 review 历史与反馈机制

## 当前可运行能力

已完成第一版工程骨架：

- pnpm monorepo。
- `@mcodefine/core` 核心 review API。
- `@mcodefine/git-adapter` staged / unstaged / commit / range / branch diff 获取。
- `@mcodefine/langgraph-runtime`，已接入真实 `@langchain/langgraph` 的 `StateGraph`。
- `@mcodefine/model-gateway`，包含 mock provider 与 OpenAI-compatible provider 雏形。
- `@mcodefine/cli`，支持 `mcodefine review` 基础命令。
- `@mcodefine/desktop`，macOS Electron 桌面端 MVP。
- `@mcodefine/storage`，基于本地 SQLite 保存 review runs、issues 和 model calls。
- `examples/sample-repo`，用于本地端到端验证。

## 本地运行

安装依赖：

```bash
pnpm install
```

构建与类型检查：

```bash
pnpm build
pnpm check
```

运行 sample repo 的 staged review：

```bash
pnpm dev -- review --staged --repo examples/sample-repo --format markdown
```

当前默认使用 `mock` provider，不需要 API key。后续接真实模型时，可以通过 provider 配置切换到 OpenAI-compatible endpoint。

启动 mac 桌面端：

```bash
pnpm dev:desktop
```

桌面端当前支持：

- 输入 repo path。
- 选择 staged / unstaged / commit / range / branch。
- 选择 review mode 和 privacy policy。
- 在 Settings 中选择 provider / model。
- 运行本地 MCodeFine Core。
- 展示 summary、issues、agent/model metrics。
- 从 SQLite 读取 Review History，并可恢复历史 run。

真实模型环境变量：

- OpenAI：`OPENAI_API_KEY`
- OpenRouter：`OPENROUTER_API_KEY`
- Ollama：默认使用 `http://localhost:11434/v1`，可用 `OLLAMA_BASE_URL` 覆盖。

本地数据库默认路径：

```text
~/.mcodefine/mcodefine.db
```
