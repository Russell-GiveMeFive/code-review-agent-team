const form = document.querySelector("#review-form");
const targetType = document.querySelector("#target-type");
const targetRefField = document.querySelector("#target-ref-field");
const statusEl = document.querySelector("#status");
const issuesEl = document.querySelector("#issues");
const callsEl = document.querySelector("#model-calls");
const issueCountEl = document.querySelector("#issue-count");
const metricIssues = document.querySelector("#metric-issues");
const metricCost = document.querySelector("#metric-cost");
const metricLatency = document.querySelector("#metric-latency");
const metricProvider = document.querySelector("#metric-provider");
const runButton = document.querySelector("#run-button");
const repoPathInput = document.querySelector("#repo-path");
const browseButton = document.querySelector("#browse-button");
const refreshButton = document.querySelector("#refresh-button");
const settingsButton = document.querySelector("#settings-button");
const navItems = [...document.querySelectorAll("[data-view]")];
const views = [...document.querySelectorAll(".view")];
const globalSearch = document.querySelector("#global-search");
const searchResults = document.querySelector("#search-results");
const searchCount = document.querySelector("#search-count");
const historyList = document.querySelector("#history-list");
const historyCount = document.querySelector("#history-count");
const defaultTarget = document.querySelector("#settings-default-target");
const defaultPrivacy = document.querySelector("#settings-default-privacy");
const providerSelect = document.querySelector("#settings-provider");
const modelInput = document.querySelector("#settings-model");
const modelRoutes = [...document.querySelectorAll("[data-model-route]")];
const topbarCurrent = document.querySelector(".top-tabs strong");

const VIEW_LABELS = {
  review: "Review",
  search: "Search",
  history: "History",
  models: "Models",
  settings: "Settings",
};

const AGENT_ICONS = {
  bug_reviewer: "#icon-bug",
  security_reviewer: "#icon-shield",
  test_reviewer: "#icon-flask",
  dfx_reviewer: "#icon-dfx",
  judge: "#icon-gavel",
  orchestrator: "#icon-brain",
};

const CATEGORY_ICONS = {
  bug: "#icon-bug",
  security: "#icon-shield",
  test: "#icon-flask",
  performance: "#icon-clock",
  style: "#icon-review",
  architecture: "#icon-brain",
  dfx: "#icon-dfx",
};

let lastRequest = null;
let lastResponse = null;
let history = [];

targetType.addEventListener("change", () => {
  targetRefField.classList.toggle("hidden", ["staged", "unstaged"].includes(targetType.value));
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await runCurrentReview();
});

browseButton.addEventListener("click", async () => {
  const result = await window.mcodefine.openRepoDialog();
  if (!result?.canceled && result.path) {
    repoPathInput.value = result.path;
    switchView("review");
  }
});

refreshButton.addEventListener("click", async () => {
  if (lastRequest) {
    await runReview(lastRequest);
  } else {
    await runCurrentReview();
  }
});

settingsButton.addEventListener("click", () => {
  switchView("settings");
});

for (const item of navItems) {
  item.addEventListener("click", () => {
    const view = item.dataset.view;
    if (view) switchView(view);
  });
}

for (const item of document.querySelectorAll("[data-target-preset]")) {
  item.addEventListener("click", () => {
    targetType.value = item.dataset.targetPreset;
    targetType.dispatchEvent(new Event("change"));
    switchView("review");
  });
}

globalSearch.addEventListener("input", () => {
  renderSearch(globalSearch.value);
});

defaultTarget.addEventListener("change", () => {
  targetType.value = defaultTarget.value;
  targetType.dispatchEvent(new Event("change"));
});

defaultPrivacy.addEventListener("change", () => {
  document.querySelector("#privacy-policy").value = defaultPrivacy.value;
});

providerSelect.addEventListener("change", () => {
  if (providerSelect.value === "mock") modelInput.value = "mock-reviewer";
  if (providerSelect.value === "openai") modelInput.value = "gpt-4.1";
  if (providerSelect.value === "openrouter") modelInput.value = "anthropic/claude-3.5-sonnet";
  if (providerSelect.value === "ollama") modelInput.value = "qwen2.5-coder";
  updateModelRoutes();
});

modelInput.addEventListener("input", updateModelRoutes);

document.addEventListener("keydown", (event) => {
  const meta = event.metaKey || event.ctrlKey;
  if (!meta) return;
  const key = event.key.toLowerCase();
  if (key === "k") {
    event.preventDefault();
    switchView("search");
    setTimeout(() => globalSearch?.focus(), 20);
  } else if (key === "r") {
    event.preventDefault();
    if (lastRequest) void runReview(lastRequest);
    else void runCurrentReview();
  } else if (key === "enter" && document.activeElement !== runButton) {
    if (document.querySelector("#view-review")?.classList.contains("active")) {
      event.preventDefault();
      void runCurrentReview();
    }
  }
});

void loadPersistentHistory();
updateModelRoutes();

function buildRequestFromForm() {
  const data = new FormData(form);
  return {
    repoPath: String(data.get("repoPath") ?? ""),
    targetType: String(data.get("targetType") ?? "staged"),
    targetRef: String(data.get("targetRef") ?? ""),
    mode: String(data.get("mode") ?? "quick"),
    privacyPolicy: String(data.get("privacyPolicy") ?? "diff_plus_context"),
    provider: providerSelect.value,
    model: modelInput.value.trim() || "mock-reviewer",
  };
}

async function runCurrentReview() {
  await runReview(buildRequestFromForm());
}

async function runReview(request) {
  setStatus("running", "Running");
  runButton.disabled = true;
  lastRequest = request;
  switchView("review");

  try {
    const response = await window.mcodefine.runReview(request);
    lastResponse = response;
    addHistory(request, response);
    renderReview(response);
    renderSearch(globalSearch.value);
    renderHistory();
    await loadPersistentHistory();
    setStatus("done", "Complete");
  } catch (error) {
    setStatus("error", "Failed");
    renderError(error);
  } finally {
    runButton.disabled = false;
  }
}

function switchView(name) {
  for (const view of views) {
    view.classList.toggle("active", view.id === `view-${name}`);
  }
  for (const item of document.querySelectorAll(".nav-item")) {
    item.classList.toggle("active", item.dataset.view === name);
  }
  if (topbarCurrent && VIEW_LABELS[name]) {
    topbarCurrent.textContent = VIEW_LABELS[name];
  }
}

function addHistory(request, response) {
  history = [
    {
      id: response.runId,
      request,
      response,
      createdAt: new Date().toLocaleString(),
    },
    ...history,
  ].slice(0, 20);
}

function renderReview(response) {
  metricIssues.textContent = String(response.summary.totalIssues);
  metricCost.textContent = `$${response.metrics.totalCost.toFixed(4)}`;
  metricLatency.textContent = formatLatency(response.metrics.totalLatencyMs);
  if (metricProvider) {
    const uniqueProviders = [
      ...new Set(response.metrics.modelCalls.map((call) => call.provider)),
    ];
    metricProvider.textContent = uniqueProviders.join(" · ") || providerSelect.value;
  }
  issueCountEl.textContent = response.summary.totalIssues > 0
    ? `${response.summary.totalIssues} found`
    : "clean";

  if (response.issues.length === 0) {
    issuesEl.className = "issues empty";
    issuesEl.innerHTML = `
      <p><strong style="display:block;color:var(--text-strong);font-size:14px;font-weight:660;margin-bottom:4px;">No issues found</strong>
      本次 review 没有发现明确问题。可以尝试切换 mode 或调整 privacy 策略再跑一次。</p>
    `;
  } else {
    issuesEl.className = "issues";
    issuesEl.innerHTML = response.issues.map(renderIssue).join("");
    bindIssueToggles();
  }

  if (response.metrics.modelCalls.length === 0) {
    callsEl.className = "calls empty";
    callsEl.innerHTML = "<p>暂无模型调用记录。</p>";
  } else {
    callsEl.className = "calls";
    callsEl.innerHTML = response.metrics.modelCalls.map(renderCall).join("");
  }
}

function bindIssueToggles() {
  for (const issue of issuesEl.querySelectorAll(".issue")) {
    issue.addEventListener("click", (event) => {
      if (event.target instanceof HTMLAnchorElement) return;
      issue.classList.toggle("expanded");
    });
  }
}

function formatLatency(ms) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function renderSearch(query) {
  const value = query.trim().toLowerCase();
  if (!value || !lastResponse) {
    searchCount.textContent = value ? "0 matches" : "No query";
    searchResults.className = "issues empty";
    searchResults.innerHTML = "<p>输入关键词后会在这里显示匹配结果。</p>";
    return;
  }

  const issues = lastResponse.issues.filter((issue) =>
    [issue.title, issue.file, issue.category, issue.severity, issue.sourceAgent, issue.sourceModel]
      .join(" ")
      .toLowerCase()
      .includes(value),
  );

  const calls = lastResponse.metrics.modelCalls.filter((call) =>
    [call.agentRole, call.provider, call.model, call.status].join(" ").toLowerCase().includes(value),
  );

  const total = issues.length + calls.length;
  searchCount.textContent = `${total} match${total === 1 ? "" : "es"}`;

  if (total === 0) {
    searchResults.className = "issues empty";
    searchResults.innerHTML = `<p>没有匹配到 "${escapeHtml(query)}"。试试用 file 名或 agent 角色搜索。</p>`;
    return;
  }

  searchResults.className = "issues";
  searchResults.innerHTML = issues.map(renderIssue).join("") + calls.map(renderCall).join("");
  for (const issue of searchResults.querySelectorAll(".issue")) {
    issue.addEventListener("click", () => issue.classList.toggle("expanded"));
  }
}

function renderHistory() {
  historyCount.textContent = `${history.length} runs`;
  if (history.length === 0) {
    historyList.className = "history-list empty";
    historyList.innerHTML = "<p>暂无历史记录。</p>";
    return;
  }

  historyList.className = "history-list";
  historyList.innerHTML = history
    .map(
      (item) => `
        <button class="history-row" type="button" data-run-id="${escapeHtml(item.id)}">
          <span>${escapeHtml(item.response?.summary?.title ?? item.summaryTitle ?? "Untitled run")}</span>
          <small>${escapeHtml(item.request?.targetType ?? item.targetType ?? "")} · ${escapeHtml(item.createdAt ?? item.completedAt ?? "")}</small>
          <svg><use href="#icon-chevron"></use></svg>
        </button>
      `,
    )
    .join("");

  for (const row of historyList.querySelectorAll("[data-run-id]")) {
    row.addEventListener("click", async () => {
    const item = history.find((entry) => entry.id === row.dataset.runId);
    if (!item) return;
      const response = item.response ?? await window.mcodefine.getHistoryRun(item.id);
      if (!response) return;
      lastRequest = item.request ?? storedRunToRequest(item);
      lastResponse = response;
      applyRequestToForm(lastRequest);
      renderReview(response);
      switchView("review");
    });
  }
}

function applyRequestToForm(request) {
  repoPathInput.value = request.repoPath;
  targetType.value = request.targetType;
  document.querySelector("#target-ref").value = request.targetRef ?? "";
  document.querySelector("#mode").value = request.mode;
  document.querySelector("#privacy-policy").value = request.privacyPolicy;
  targetType.dispatchEvent(new Event("change"));
}

async function loadPersistentHistory() {
  const rows = await window.mcodefine.listHistory();
  history = rows.map((row) => ({
    ...row,
    createdAt: row.completedAt,
  }));
  renderHistory();
}

function storedRunToRequest(run) {
  return {
    repoPath: run.repoPath,
    targetType: run.targetType,
    targetRef: run.targetRef ?? "",
    mode: run.mode,
    privacyPolicy: document.querySelector("#privacy-policy").value,
    provider: providerSelect.value,
    model: modelInput.value.trim() || "mock-reviewer",
  };
}

function updateModelRoutes() {
  const label = `${providerSelect.value} / ${modelInput.value.trim() || "mock-reviewer"}`;
  for (const route of modelRoutes) {
    route.textContent = label;
  }
}

function renderIssue(issue) {
  const iconHref = CATEGORY_ICONS[issue.category] ?? AGENT_ICONS[issue.sourceAgent] ?? "#icon-review";
  return `
    <article class="issue ${escapeHtml(issue.severity)}" data-category="${escapeHtml(issue.category)}">
      <div class="item-icon">
        <svg><use href="${iconHref}"></use></svg>
      </div>
      <div class="issue-top">
        <span class="severity">${escapeHtml(issue.severity)}</span>
        <span class="category">${escapeHtml(issue.category)}</span>
        <span class="confidence">${Math.round(issue.confidence * 100)}%</span>
      </div>
      <h4>${escapeHtml(issue.title)}</h4>
      <code>${escapeHtml(issue.file)}${issue.line ? `:${issue.line}` : ""}</code>
      <p>${escapeHtml(issue.description)}</p>
      <dl>
        <dt>Risk</dt>
        <dd>${escapeHtml(issue.risk)}</dd>
        <dt>Suggestion</dt>
        <dd>${escapeHtml(issue.suggestion)}</dd>
      </dl>
      <footer title="${escapeHtml(issue.sourceAgent)} · ${escapeHtml(issue.sourceModel)}">
        <span class="source-agent">${escapeHtml(issue.sourceAgent.replace("_reviewer", ""))}</span>
        <svg class="chevron"><use href="#icon-chevron"></use></svg>
      </footer>
    </article>
  `;
}

function renderCall(call) {
  const iconHref = AGENT_ICONS[call.agentRole] ?? "#icon-models";
  return `
    <article class="call ${escapeHtml(call.status)}">
      <div class="item-icon">
        <svg><use href="${iconHref}"></use></svg>
      </div>
      <strong>${escapeHtml(call.agentRole)}</strong>
      <span>${escapeHtml(call.provider)} / ${escapeHtml(call.model)}</span>
      <small>${formatLatency(call.latencyMs)} · ${call.inputTokens} in · ${call.outputTokens} out</small>
    </article>
  `;
}

function renderError(error) {
  issuesEl.className = "issues empty";
  issuesEl.innerHTML = `
    <p><strong style="display:block;color:var(--red);font-size:14px;font-weight:660;margin-bottom:4px;">Review failed</strong>
    ${escapeHtml(error?.message ?? String(error))}</p>
  `;
  callsEl.className = "calls empty";
  callsEl.innerHTML = "<p>本次 review 未完成。</p>";
}

function setStatus(kind, text) {
  statusEl.className = `status ${kind}`;
  statusEl.textContent = text;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
