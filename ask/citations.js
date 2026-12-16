export const siteOrigin = "https://sustainablebusinesssmart.com";
const sourceRoute = /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*$/u;

export const tools = {
  "needs-diagnosis": ["可持续商业需求诊断", "梳理企业现状、优先议题和转型起点。"],
  "strategy-design": ["可持续商业战略设计", "用企业四要素筛选重大议题，确定战略方向。"],
  "strategy-implementation": ["可持续商业战略实施", "把战略转化为岗位职责、业务流程和衡量指标。"],
  "business-model-innovation": ["可持续商业模式创新", "分析价值主张、收入逻辑和产业协作。"],
  "organizational-transformation": ["可持续商业组织转型", "诊断变革阻力，规划沟通、协作和分阶段行动。"],
  "management-system": ["可持续商业管理体系建设", "把治理、制度、数据和披露纳入持续改善体系。"]
};

export function sourceLink(source) {
  if (!sourceRoute.test(source?.path || "")) return null;
  return source.path + (source.anchor ? "#" + encodeURIComponent(source.anchor) : "");
}

function stripRawIds(text) {
  return text.replace(/[（(]\s*(?:(?:E\d+(?:\.\d+)?|S\d+)[、，,\s]*)+[）)]/gu, "")
    .replace(/\bE\d+(?:\.\d+)?\b|(?:IFRS[ \u00a0])?\bS\d+\b/gu,
      token => token.startsWith("IFRS") ? token : "");
}

export function visibleDraft(text) {
  return stripRawIds(text.split("§§", 1)[0]
    .replace(/§$/u, "")
    .replace(/\[S\d+\]/gu, "")
    .replace(/\[(?:S\d*)?$/u, "")
    .replace(/\bE\d*\.?\d*$/u, ""));
}

// Buffer one trailing section sign because the separator can span two deltas.
export function createCitationStream(emit) {
  let raw = "";
  let tail = "";
  let ended = false;
  return {
    push(chunk) {
      if (ended) return;
      const pending = tail + chunk;
      const marker = pending.indexOf("§§");
      ended = marker !== -1;
      tail = !ended && pending.endsWith("§") ? "§" : "";
      const body = ended ? pending.slice(0, marker) : pending.slice(0, pending.length - tail.length);
      raw += body;
      if (body) emit(body);
    },
    text() { return raw; }
  };
}

export function replaceCitations(raw, evidence) {
  const sources = [];
  const used = new Map();
  // Citation links are generated here using the indexed site, so model-authored links are removed.
  const prose = raw.split("§§", 1)[0].replace(/!?\[([^\]\n]+)\]\([^\n)]*\)/gu, "$1");
  const body = prose.replace(/\[S(\d+)\]/gu, (_marker, id) => {
    const reference = evidence[Number(id) - 1];
    const link = sourceLink(reference);
    if (!link) return "";
    const key = reference.path + "\n" + (reference.anchor || reference.locator || "");
    if (!used.has(key)) {
      const number = sources.length + 1;
      used.set(key, number);
      sources.push({ ...reference, number });
    }
    return "[" + used.get(key) + "](" + link + ")";
  });
  return { answer: stripRawIds(body).replace(/\[(?:S\d*)?$/u, "").trim(), sources };
}

export function groupSources(sources) {
  const pages = new Map();
  for (const source of sources) {
    if (!sourceLink(source)) continue;
    if (!pages.has(source.path)) pages.set(source.path, { ...source, numbers: [], locators: new Set() });
    const page = pages.get(source.path);
    if (source.number) page.numbers.push(source.number);
    if (source.locator) page.locators.add(source.locator);
  }
  return [...pages.values()];
}

export function plainHistory(text) {
  return stripRawIds(text.replace(/\[\d+\]\(\/[^\n)]*\)/gu, "")
    .replace(/\[S\d+\]/gu, "").split("§§", 1)[0]);
}

export async function* responseLines(response) {
  // Some embedded browsers expose fetch without a readable response stream.
  // Consume the same request as text so a fallback cannot trigger a second charge.
  if (typeof response.body?.getReader !== "function" || typeof TextDecoder !== "function") {
    yield* (await response.text()).split(/\r?\n/u);
    return;
  }
  yield* streamLines(response.body);
}

export async function* streamLines(stream) {
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  let buffer = "";
  let finished = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) { finished = true; break; }
      buffer += decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n")) !== -1) {
        yield buffer.slice(0, end).replace(/\r$/u, "");
        buffer = buffer.slice(end + 1);
      }
      if (buffer.length > 128_000) throw new Error("Stream line too long");
    }
    buffer += decoder.decode();
    if (buffer) yield buffer.replace(/\r$/u, "");
  } finally {
    if (!finished) reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
