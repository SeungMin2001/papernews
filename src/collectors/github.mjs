import { compactText, dateDaysAgo, fetchJson, inferTags, isWithinLastDays, uniqueBy } from "./utils.mjs";

export async function fetchGitHubReadmeImageFromUrl(githubUrl, { token } = {}) {
  const fullName = parseGitHubRepoUrl(githubUrl);
  if (!fullName) return null;

  const headers = githubHeaders(token);
  const repo = await fetchJson(`https://api.github.com/repos/${fullName}`, { headers, timeoutMs: 8000 });
  return hydrateRepoImage(
    {
      fullName,
      defaultBranch: repo.default_branch ?? "main",
      fallbackImageUrl: repo.owner?.avatar_url ?? "",
      imageSource: "avatar",
    },
    headers,
  );
}

export async function fetchGitHubRepos({ token, limit = 24, windowDays = 3 } = {}) {
  const searchSince = dateDaysAgo(windowDays);
  const queries = [
    { label: "LLM", q: `topic:llm created:>=${searchSince} stars:>=1` },
    { label: "Agent", q: `topic:agents created:>=${searchSince} stars:>=1` },
    { label: "RAG", q: `topic:rag created:>=${searchSince} stars:>=1` },
    { label: "AI", q: `topic:artificial-intelligence created:>=${searchSince} stars:>=1` },
    { label: "Paper", q: `arxiv in:readme created:>=${searchSince} stars:>=1` },
    { label: "Project", q: `topic:machine-learning created:>=${searchSince} stars:>=2` },
  ];

  const headers = githubHeaders(token);

  const results = await Promise.allSettled(
    queries.map(async ({ label, q }) => {
      const params = new URLSearchParams({
        q,
        sort: "stars",
        order: "desc",
        per_page: "20",
      });
      const payload = await fetchJson(`https://api.github.com/search/repositories?${params}`, { headers });
      return (payload.items ?? []).map((repo) => normalizeRepo(repo, label));
    }),
  );

  const repos = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));

  const rankedRepos = uniqueBy(repos, (repo) => repo.fullName)
    .filter((repo) => isWithinLastDays(repo.createdAt, windowDays))
    .sort((a, b) => repoSignalScore(b) - repoSignalScore(a))
    .slice(0, limit);

  const hydrated = await Promise.allSettled(rankedRepos.map((repo) => hydrateRepoImage(repo, headers)));
  return hydrated.map((result, index) => (result.status === "fulfilled" ? result.value : withAvatarImage(rankedRepos[index])));
}

function githubHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function normalizeRepo(repo, label) {
  const description = repo.description ?? "";
  const topics = Array.isArray(repo.topics) ? repo.topics : [];

  return {
    id: repo.id,
    type: "repo",
    source: "GitHub",
    title: repo.full_name,
    fullName: repo.full_name,
    owner: repo.owner?.login ?? "",
    summary: compactText(description),
    imageUrl: "",
    fallbackImageUrl: repo.owner?.avatar_url ?? "",
    imageSource: "avatar",
    stars: repo.stargazers_count ?? 0,
    forks: repo.forks_count ?? 0,
    watchers: repo.watchers_count ?? 0,
    language: repo.language ?? "Unknown",
    defaultBranch: repo.default_branch ?? "main",
    topics: topics.slice(0, 6),
    category: label,
    createdAt: repo.created_at,
    updatedAt: repo.updated_at,
    pushedAt: repo.pushed_at,
    tags: inferTags(repo.full_name, description, topics.join(" ")),
    links: {
      github: repo.html_url,
    },
  };
}

function repoSignalScore(repo) {
  const categoryBoost = {
    LLM: 24,
    Agent: 24,
    RAG: 22,
    Paper: 18,
    Project: 14,
    AI: 12,
  }[repo.category] ?? 0;

  return repo.stars * 100 + repo.forks * 15 + repo.topics.length * 2 + categoryBoost + (repo.summary ? 4 : 0);
}

function parseGitHubRepoUrl(githubUrl) {
  try {
    const url = new URL(githubUrl);
    if (!url.hostname.endsWith("github.com")) return "";
    const [owner, repo] = url.pathname.split("/").filter(Boolean);
    if (!owner || !repo) return "";
    return `${owner}/${repo.replace(/\.git$/i, "")}`;
  } catch {
    return "";
  }
}

async function hydrateRepoImage(repo, headers) {
  try {
    const readme = await fetchJson(`https://api.github.com/repos/${repo.fullName}/readme`, { headers, timeoutMs: 8000 });
    const markdown = decodeReadme(readme);
    const imageUrl = pickReadmeImage(markdown, {
      fullName: repo.fullName,
      defaultBranch: repo.defaultBranch,
      readmePath: readme.path ?? "README.md",
    });

    if (imageUrl) {
      return {
        ...repo,
        imageUrl,
        imageSource: "readme",
      };
    }
  } catch {
    // README images are best-effort. Avatar fallback keeps the ranking usable.
  }

  return withAvatarImage(repo);
}

function withAvatarImage(repo) {
  return {
    ...repo,
    imageUrl: repo.fallbackImageUrl,
    imageSource: "avatar",
  };
}

function decodeReadme(readme) {
  if (!readme?.content || readme.encoding !== "base64") return "";
  return Buffer.from(readme.content.replace(/\s/g, ""), "base64").toString("utf8");
}

function pickReadmeImage(markdown, repo) {
  const candidates = extractReadmeImageCandidates(markdown)
    .map((candidate, index) => ({
      ...candidate,
      index,
      url: resolveReadmeImageUrl(candidate.url, repo),
    }))
    .filter((candidate) => candidate.url && !isBadgeLikeImage(candidate))
    .map((candidate) => ({
      ...candidate,
      score: imageCandidateScore(candidate),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);

  return candidates[0]?.url ?? "";
}

function extractReadmeImageCandidates(markdown) {
  if (!markdown) return [];

  const candidates = [];
  const markdownImagePattern = /!\[([^\]]*)]\((<[^>]+>|[^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
  const htmlImagePattern = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  const htmlAltPattern = /\balt=["']([^"']+)["']/i;

  for (const match of markdown.matchAll(markdownImagePattern)) {
    candidates.push({
      alt: match[1] ?? "",
      url: cleanImageUrl(match[2]),
    });
  }

  for (const match of markdown.matchAll(htmlImagePattern)) {
    const tag = match[0] ?? "";
    candidates.push({
      alt: tag.match(htmlAltPattern)?.[1] ?? "",
      url: cleanImageUrl(match[1]),
    });
  }

  return candidates;
}

function cleanImageUrl(value) {
  return String(value ?? "")
    .trim()
    .replace(/^<|>$/g, "")
    .replace(/^["']|["']$/g, "");
}

function resolveReadmeImageUrl(url, { fullName, defaultBranch, readmePath }) {
  if (!url || url.startsWith("#") || url.startsWith("data:") || url.startsWith("mailto:")) return "";
  if (url.startsWith("//")) return `https:${url}`;
  if (/^https?:\/\//i.test(url)) return normalizeGitHubImageUrl(url);

  const baseDir = readmePath.includes("/") ? readmePath.split("/").slice(0, -1).join("/") : "";
  const rawPath = url.startsWith("/") ? url.slice(1) : [baseDir, url].filter(Boolean).join("/");
  const normalizedPath = normalizePath(rawPath);
  return encodeURI(`https://raw.githubusercontent.com/${fullName}/${defaultBranch}/${normalizedPath}`);
}

function normalizeGitHubImageUrl(url) {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parsed.hostname === "github.com" && parts.length >= 5 && parts[2] === "blob") {
      const [owner, repo, , branch, ...pathParts] = parts;
      return encodeURI(`https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${pathParts.join("/")}`);
    }
  } catch {
    return url;
  }
  return url;
}

function normalizePath(path) {
  const parts = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

function isBadgeLikeImage(candidate) {
  const text = `${candidate.url} ${candidate.alt}`.toLowerCase();
  const badgeSignals = [
    "badge",
    "shields.io",
    "img.shields.io",
    "badgen.net",
    "codecov",
    "coveralls",
    "sonarcloud",
    "github/actions/workflows",
    "github.com/actions",
    "badge.svg",
    "license.svg",
    "pypi/v",
    "npm/v",
    "version.svg",
  ];
  return badgeSignals.some((signal) => text.includes(signal));
}

function imageCandidateScore(candidate) {
  const text = `${candidate.url} ${candidate.alt}`.toLowerCase();
  const positiveSignals = [
    "screenshot",
    "demo",
    "preview",
    "teaser",
    "overview",
    "banner",
    "cover",
    "architecture",
    "assets/",
    "images/",
    "media/",
    "docs/",
    "examples/",
  ];

  let score = 10;
  for (const signal of positiveSignals) {
    if (text.includes(signal)) score += 12;
  }
  if (/\.(png|jpe?g|webp|gif)(\?|#|$)/i.test(candidate.url)) score += 8;
  if (/\.svg(\?|#|$)/i.test(candidate.url)) score -= 4;
  if (text.includes("logo")) score += 2;
  return score;
}
