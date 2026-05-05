import { compactText, fetchJson, inferTags, pickFirstNumber, safeArray } from "./utils.mjs";

const MODELS_URL = "https://artificialanalysis.ai/api/v2/data/llms/models";

export async function fetchArtificialAnalysisModels({ apiKey, limit = 20 } = {}) {
  if (!apiKey) {
    return {
      status: "needs_key",
      items: [],
      message: "ARTIFICIAL_ANALYSIS_API_KEY가 설정되면 모델 순위를 자동 수집합니다.",
      links: {
        api: "https://artificialanalysis.ai/api-reference",
        hardware: "https://artificialanalysis.ai/benchmarks/hardware",
      },
    };
  }

  const payload = await fetchJson(MODELS_URL, {
    headers: { "x-api-key": apiKey },
  });
  const rows = safeArray(payload, ["data", "models", "items", "results"]);
  const items = rows
    .map(normalizeModel)
    .filter((model) => model.title)
    .sort((a, b) => (b.intelligenceIndex ?? -1) - (a.intelligenceIndex ?? -1))
    .slice(0, limit);

  return {
    status: "ok",
    items,
    message: "Artificial Analysis LLM API에서 가져온 모델 순위입니다.",
    links: {
      api: "https://artificialanalysis.ai/api-reference",
      hardware: "https://artificialanalysis.ai/benchmarks/hardware",
    },
  };
}

function normalizeModel(row) {
  const title = row.name ?? row.model_name ?? row.display_name ?? row.id ?? row.slug ?? "Unknown model";
  const provider = row.creator ?? row.provider ?? row.organization ?? row.developer ?? row.company ?? "";
  const summary = row.description ?? row.notes ?? "";
  const intelligenceIndex = pickFirstNumber(row, [
    "artificial_analysis_intelligence_index",
    "intelligence_index",
    "aa_intelligence_index",
    "quality_index",
    "quality_score",
    "index",
  ]);
  const outputSpeed = pickFirstNumber(row, [
    "output_speed",
    "output_speed_tokens_per_second",
    "median_output_tokens_per_second",
    "tokens_per_second",
  ]);
  const price = pickFirstNumber(row, [
    "price_1m_blended_3_to_1",
    "blended_price",
    "price_per_million_tokens",
    "median_price",
  ]);

  return {
    id: row.id ?? row.slug ?? title,
    type: "model",
    source: "Artificial Analysis",
    title,
    provider,
    summary: compactText(summary),
    intelligenceIndex,
    outputSpeed,
    price,
    tags: inferTags(title, provider, summary),
    links: {
      artificialAnalysis: row.url ?? "https://artificialanalysis.ai/models",
    },
  };
}
