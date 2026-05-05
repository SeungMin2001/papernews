import { fetchArtificialAnalysisModels } from "./artificial-analysis.mjs";
import { fetchGitHubRepos } from "./github.mjs";
import { fetchHuggingFacePapers } from "./huggingface.mjs";
import { dateDaysAgo, isSameDateInTimezone, todayInTimezone } from "./utils.mjs";

const WINDOW_DAYS = 3;

export async function collectBriefing({ env = process.env } = {}) {
  const date = todayInTimezone();
  const recentDates = Array.from({ length: WINDOW_DAYS }, (_, index) => dateDaysAgo(index));
  const previousDates = Array.from({ length: WINDOW_DAYS }, (_, index) => dateDaysAgo(index + WINDOW_DAYS));
  const sourceRuns = await Promise.allSettled([
    fetchRecentHuggingFacePapers({ dates: recentDates, token: env.HF_TOKEN, githubToken: env.GITHUB_TOKEN }),
    fetchRecentHuggingFacePapers({ dates: previousDates, token: env.HF_TOKEN, githubToken: env.GITHUB_TOKEN }),
    fetchGitHubRepos({ token: env.GITHUB_TOKEN, windowDays: WINDOW_DAYS }),
    fetchArtificialAnalysisModels({ apiKey: env.ARTIFICIAL_ANALYSIS_API_KEY || env.AA_API_KEY }),
  ]);

  const [papersRun, previousPapersRun, reposRun, modelsRun] = sourceRuns;
  const recentPapers = unwrapItems(papersRun);
  const previousPaperIds = new Set(unwrapItems(previousPapersRun).map((paper) => paper.id));
  const papers = recentPapers
    .filter((paper) => !previousPaperIds.has(paper.id))
    .map((paper) => withPaperRank(paper, date))
    .sort((a, b) => b.rankScore - a.rankScore);
  const repos = unwrapItems(reposRun);
  const modelResult = modelsRun.status === "fulfilled" ? modelsRun.value : { status: "error", items: [], message: modelsRun.reason?.message };
  const models = modelResult.items ?? [];
  const emerging = buildEmergingRanking({ papers, repos });

  return {
    app: "PaperNews",
    date,
    generatedAt: new Date().toISOString(),
    summary: {
      emerging: emerging.length,
      papers: papers.length,
      repos: repos.length,
      models: models.length,
      sourcesOnline: [papersRun, reposRun, modelsRun].filter((run) => run.status === "fulfilled").length,
    },
    highlights: buildHighlights({ emerging, papers, repos, models, modelResult }),
    sources: {
      huggingface: {
        ...sourceStatus(papersRun, "Hugging Face Papers"),
        count: papers.length,
        message: `${recentPapers.length} recent papers, ${papers.length} new versus previous window`,
      },
      github: sourceStatus(reposRun, "GitHub Search"),
      artificialAnalysis: {
        name: "Artificial Analysis",
        status: modelResult.status ?? (modelsRun.status === "fulfilled" ? "ok" : "error"),
        message: modelResult.message ?? (modelsRun.status === "rejected" ? modelsRun.reason?.message : ""),
        links: modelResult.links ?? {
          api: "https://artificialanalysis.ai/api-reference",
          hardware: "https://artificialanalysis.ai/benchmarks/hardware",
        },
      },
    },
    sections: {
      emerging,
      papers,
      repos,
      models,
    },
  };
}

function unwrapItems(result) {
  if (result.status !== "fulfilled") return [];
  if (Array.isArray(result.value)) return result.value;
  return result.value?.items ?? [];
}

async function fetchRecentHuggingFacePapers({ dates, token, githubToken }) {
  const results = await Promise.allSettled(
    dates.map((date) => fetchHuggingFacePapers({ date, token, githubToken, limit: 40 })),
  );
  const papers = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
  return uniqueById(papers);
}

function uniqueById(items) {
  const seen = new Set();
  return items.filter((item) => {
    if (!item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function sourceStatus(result, name) {
  if (result.status === "fulfilled") {
    const items = Array.isArray(result.value) ? result.value : result.value?.items ?? [];
    return { name, status: "ok", count: items.length };
  }
  return { name, status: "error", message: result.reason?.message ?? "Unknown error" };
}

function buildHighlights({ emerging, papers, repos, models, modelResult }) {
  const highlights = [];

  if (emerging[0]) {
    highlights.push({
      title: "최근 3일 신규 후보",
      body: `${emerging[0].typeLabel}: ${emerging[0].title} (${emerging[0].rankScore}점)`,
      href: primaryHref(emerging[0]),
    });
  }

  if (papers[0]) {
    highlights.push({
      title: "최근 3일 신규 논문",
      body: `${papers[0].title}${papers[0].votes ? ` (${papers[0].votes} votes)` : ""}`,
      href: papers[0].links.huggingface,
    });
  }

  if (repos[0]) {
    highlights.push({
      title: "최근 3일 신규 레포",
      body: `${repos[0].fullName} (${repos[0].stars.toLocaleString()} stars)`,
      href: repos[0].links.github,
    });
  }

  if (models[0]) {
    const indexText = models[0].intelligenceIndex === null ? "" : `, index ${models[0].intelligenceIndex}`;
    highlights.push({
      title: "모델 순위",
      body: `${models[0].title}${models[0].provider ? ` by ${models[0].provider}` : ""}${indexText}`,
      href: models[0].links.artificialAnalysis,
    });
  } else if (modelResult.status === "needs_key") {
    highlights.push({
      title: "모델 순위",
      body: "Artificial Analysis API key를 설정하면 모델 랭킹이 자동으로 붙습니다.",
      href: modelResult.links.api,
    });
  }

  highlights.push({
    title: "하드웨어 벤치마크",
    body: "공식 API 범위가 확인되기 전까지는 원본 페이지로 연결합니다.",
    href: "https://artificialanalysis.ai/benchmarks/hardware",
  });

  return highlights;
}

function buildEmergingRanking({ papers, repos }) {
  return [
    ...papers.map((paper) => ({
      ...paper,
      typeLabel: "논문",
      rankSource: "HF 신규",
    })),
    ...repos.map((repo) => withRepoRank(repo)),
  ]
    .sort((a, b) => b.rankScore - a.rankScore)
    .slice(0, 30);
}

function withPaperRank(paper, date) {
  const tagBoost = tagScore(paper.tags);
  const publishedToday = isSameDateInTimezone(paper.publishedAt, date);
  const rankScore = Math.round((paper.votes ?? 0) * 10 + tagBoost + (publishedToday ? 35 : 0));
  const rankReasons = [
    `${paper.votes ?? 0} HF votes`,
    "이전 비교 구간에는 없었음",
    publishedToday ? "오늘 공개" : "최근 3일 트렌딩",
  ].filter(Boolean);

  return {
    ...paper,
    isRecent: true,
    rankScore,
    rankReasons,
  };
}

function withRepoRank(repo) {
  const tagBoost = tagScore(repo.tags);
  const categoryBoost = {
    LLM: 24,
    Agent: 24,
    RAG: 22,
    Paper: 18,
    Project: 14,
    AI: 12,
  }[repo.category] ?? 0;
  const rankScore = Math.round(repo.stars * 100 + repo.forks * 15 + tagBoost + categoryBoost + (repo.summary ? 4 : 0));
  const rankReasons = [
    "최근 3일 내 생성",
    `${repo.stars.toLocaleString()} stars 중심`,
    repo.forks ? `${repo.forks.toLocaleString()} forks` : null,
    repo.category ? `${repo.category} 신호` : null,
  ].filter(Boolean);

  return {
    ...repo,
    typeLabel: repo.category === "Paper" ? "코드" : "프로젝트",
    rankSource: "GitHub 신규",
    isRecent: true,
    rankScore,
    rankReasons,
  };
}

function tagScore(tags = []) {
  const weights = {
    Agent: 18,
    RAG: 16,
    LLM: 16,
    Multimodal: 12,
    Benchmark: 10,
    Infra: 8,
    Training: 8,
  };

  return tags.reduce((score, tag) => score + (weights[tag] ?? 4), 0);
}

function primaryHref(item) {
  return item.links?.huggingface ?? item.links?.github ?? item.links?.artificialAnalysis ?? "#";
}
