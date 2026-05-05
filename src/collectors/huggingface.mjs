import { compactText, fetchJson, inferTags, normalizeAuthors, safeArray, todayInTimezone } from "./utils.mjs";
import { fetchGitHubReadmeImageFromUrl } from "./github.mjs";

export async function fetchHuggingFacePapers({ date = todayInTimezone(), limit = 20, token, githubToken } = {}) {
  const params = new URLSearchParams({ date, sort: "trending" });
  const url = `https://huggingface.co/api/daily_papers?${params}`;
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const payload = await fetchJson(url, { headers });
  const rows = safeArray(payload, ["papers", "dailyPapers", "daily_papers", "items"]);
  const papers = await Promise.all(rows.map((row) => normalizePaperRow(row, date, githubToken)));

  return papers
    .filter((paper) => paper.title)
    .sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0))
    .slice(0, limit);
}

async function normalizePaperRow(row, date, githubToken) {
  const paper = row?.paper ?? row;
  const id = paper?.id ?? paper?.arxivId ?? paper?.arxiv_id ?? paper?.paper_id ?? row?.id ?? "";
  const cleanId = String(id).replace(/^arxiv:/i, "");
  const title = paper?.title ?? row?.title ?? "Untitled paper";
  const summary = paper?.summary ?? paper?.abstract ?? paper?.description ?? row?.summary ?? "";
  const votes = row?.numVotes ?? row?.votes ?? row?.upvotes ?? paper?.numVotes ?? paper?.votes ?? paper?.upvotes ?? 0;
  const publishedAt = paper?.publishedAt ?? paper?.published_at ?? row?.publishedAt ?? row?.date ?? date;
  const authors = normalizeAuthors(paper?.authors ?? row?.authors);
  const githubRepo = paper?.githubRepo ?? row?.githubRepo ?? "";
  const thumbnail = row?.thumbnail ?? paper?.thumbnail ?? row?.imageUrl ?? paper?.imageUrl ?? "";
  const readmeImage = thumbnail ? null : await readmeImageForPaper(githubRepo, githubToken);

  return {
    id: cleanId || title,
    type: "paper",
    source: "Hugging Face Papers",
    title,
    summary: compactText(summary),
    authors,
    imageUrl: thumbnail || readmeImage?.imageUrl || readmeImage?.fallbackImageUrl || "",
    fallbackImageUrl: readmeImage?.fallbackImageUrl ?? "",
    imageSource: thumbnail ? "paper" : (readmeImage?.imageSource ?? ""),
    votes: Number(votes) || 0,
    githubStars: Number(paper?.githubStars ?? row?.githubStars) || 0,
    publishedAt,
    tags: inferTags(title, summary),
    links: {
      huggingface: cleanId ? `https://huggingface.co/papers/${cleanId}` : "https://huggingface.co/papers/trending",
      arxiv: cleanId ? `https://arxiv.org/abs/${cleanId}` : null,
      github: githubRepo || null,
    },
  };
}

async function readmeImageForPaper(githubRepo, githubToken) {
  if (!githubRepo) return null;
  try {
    return await fetchGitHubReadmeImageFromUrl(githubRepo, { token: githubToken });
  } catch {
    return null;
  }
}
