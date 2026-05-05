export function todayInTimezone(timeZone = "Asia/Seoul") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function dateDaysAgo(days, timeZone = "Asia/Seoul") {
  const date = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function isSameDateInTimezone(value, dateString, timeZone = "Asia/Seoul") {
  if (!value || !dateString) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date) === dateString;
}

export function isWithinLastDays(value, days) {
  if (!value || !days) return false;
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return false;
  return Date.now() - timestamp <= days * 24 * 60 * 60 * 1000;
}

export async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "PaperNews/0.1",
        ...(options.headers ?? {}),
      },
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`${response.status} ${response.statusText}${detail ? `: ${detail.slice(0, 180)}` : ""}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function uniqueBy(items, keyFn) {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyFn(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function compactText(value, maxLength = 220) {
  if (!value) return "";
  const text = String(value).replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trim()}...`;
}

export function normalizeAuthors(authors) {
  if (!Array.isArray(authors)) return [];
  return authors
    .map((author) => {
      if (typeof author === "string") return author;
      return author?.name ?? author?.fullname ?? author?.username ?? "";
    })
    .filter(Boolean)
    .slice(0, 5);
}

export function inferTags(...parts) {
  const text = parts.filter(Boolean).join(" ").toLowerCase();
  const rules = [
    ["Agent", ["agent", "tool use", "workflow"]],
    ["RAG", ["rag", "retrieval", "rerank", "knowledge base"]],
    ["LLM", ["llm", "language model", "reasoning", "instruction"]],
    ["Multimodal", ["multimodal", "vision-language", "vlm", "image-text"]],
    ["Vision", ["vision", "diffusion", "segmentation", "detection", "image"]],
    ["Audio", ["audio", "speech", "tts", "asr", "voice"]],
    ["Benchmark", ["benchmark", "evaluation", "leaderboard", "eval"]],
    ["Training", ["training", "fine-tuning", "finetuning", "sft", "rlhf", "dpo", "grpo"]],
    ["Infra", ["serving", "inference", "latency", "throughput", "gpu", "cuda"]],
  ];

  const tags = rules
    .filter(([, needles]) => needles.some((needle) => text.includes(needle)))
    .map(([tag]) => tag);

  return tags.length ? tags.slice(0, 4) : ["AI"];
}

export function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function pickFirstNumber(object, candidates) {
  for (const key of candidates) {
    const value = object?.[key];
    const number = numberOrNull(value);
    if (number !== null) return number;
  }
  return null;
}

export function safeArray(payload, keys = []) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}
