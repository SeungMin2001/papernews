const state = {
  briefing: null,
  keyword: "",
  lang: "en",
};

const elements = {
  html: document.documentElement,
  keywordInput: document.querySelector("#keywordInput"),
  refreshButton: document.querySelector("#refreshButton"),
  languageButtons: document.querySelectorAll("[data-lang]"),
  brandEyebrow: document.querySelector(".brand .eyebrow"),
  headlineEyebrow: document.querySelector(".headline .eyebrow"),
  headlineTitle: document.querySelector("#headlineTitle"),
  resultCount: document.querySelector("#resultCount"),
  updatedAt: document.querySelector("#updatedAt"),
  emergingList: document.querySelector("#emergingList"),
  emptyState: document.querySelector("#emptyState"),
};

const copy = {
  en: {
    brandEyebrow: "New in the Last 3 Days",
    headlineEyebrow: "Trending Now",
    headlineTitle: "New rising ranking from the last 3 days",
    keywordPlaceholder: "Keyword",
    refresh: "Refresh",
    loading: "Collecting",
    itemCount: (count) => `${count} items`,
    empty: "No items to display.",
    noSummary: "No description available.",
    error: (message) => `Collection failed: ${message}`,
    locale: "en-US",
    timeZone: "America/New_York",
    timeZoneLabel: "ET",
    updated: (time) => `Updated ${time}`,
    repoAge: (duration, time) => `${duration} since launch · ${time}`,
    paperAge: (duration, time) => `${duration} since publication · ${time}`,
    duration: ({ days, hours, minutes }) => {
      if (days > 0) return `${days}d ${hours}h`;
      if (hours > 0) return `${hours}h ${minutes}m`;
      return `${minutes}m`;
    },
    types: {
      논문: "Paper",
      코드: "Code",
      프로젝트: "Project",
    },
  },
  ko: {
    brandEyebrow: "최근 3일 신규 항목",
    headlineEyebrow: "급상승 중",
    headlineTitle: "최근 3일 새로 뜬 급상승 랭킹",
    keywordPlaceholder: "키워드",
    refresh: "새로고침",
    loading: "수집 중",
    itemCount: (count) => `${count}개`,
    empty: "표시할 항목이 없습니다.",
    noSummary: "요약 정보 없음",
    error: (message) => `수집 실패: ${message}`,
    locale: "ko-KR",
    timeZone: "Asia/Seoul",
    timeZoneLabel: "KST",
    updated: (time) => `${time} 업데이트`,
    repoAge: (duration, time) => `출시 후 ${duration} · ${time}`,
    paperAge: (duration, time) => `공개 후 ${duration} · ${time}`,
    duration: ({ days, hours, minutes }) => {
      if (days > 0) return `${days}일 ${hours}시간`;
      if (hours > 0) return `${hours}시간 ${minutes}분`;
      return `${minutes}분`;
    },
    types: {
      논문: "논문",
      코드: "코드",
      프로젝트: "프로젝트",
    },
  },
};

elements.languageButtons.forEach((button) => {
  button.addEventListener("click", () => {
    state.lang = button.dataset.lang;
    render();
  });
});

elements.keywordInput.addEventListener("input", (event) => {
  state.keyword = event.target.value.trim().toLowerCase();
  render();
});

elements.refreshButton.addEventListener("click", () => loadBriefing({ refresh: true }));
setInterval(() => {
  if (state.briefing) render();
}, 60_000);

await loadBriefing();

async function loadBriefing({ refresh = false } = {}) {
  setLoading(true);
  try {
    const response = await fetch(`/api/briefing${refresh ? "?refresh=1" : ""}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.briefing = await response.json();
    render();
  } catch (error) {
    renderError(error);
  } finally {
    setLoading(false);
  }
}

function setLoading(isLoading) {
  elements.refreshButton.disabled = isLoading;
  elements.refreshButton.textContent = isLoading ? t().loading : t().refresh;
}

function render() {
  const briefing = state.briefing;
  renderChrome();
  if (!briefing) return;

  const items = filterItems(briefing.sections?.emerging ?? []);
  elements.resultCount.textContent = t().itemCount(items.length);
  elements.updatedAt.textContent = t().updated(formatTime(briefing.generatedAt));
  elements.emptyState.hidden = items.length > 0;
  elements.emptyState.textContent = t().empty;
  elements.emergingList.replaceChildren(...items.map(renderRankingItem));
}

function renderRankingItem(item, index) {
  const href = item.links?.github ?? item.links?.huggingface ?? item.links?.artificialAnalysis ?? "#";
  const metric = metricText(item);
  const type = typeLabel(item);
  const preview = imageUrl(item);

  const row = document.createElement("li");
  row.className = "ranking-item";
  row.innerHTML = `
    <span class="rank">${String(index + 1).padStart(2, "0")}</span>
    <a class="item-image" href="${escapeAttribute(href)}" target="_blank" rel="noreferrer" aria-label="${escapeAttribute(item.title)} preview">
      ${preview ? `<img src="${escapeAttribute(preview)}" data-fallback="${escapeAttribute(item.fallbackImageUrl ?? "")}" alt="" loading="lazy" />` : `<span>${escapeHtml(type.slice(0, 2).toUpperCase())}</span>`}
    </a>
    <div class="item-main">
      <div class="item-title-line">
        <a class="item-title" href="${escapeAttribute(href)}" target="_blank" rel="noreferrer">${escapeHtml(item.title)}</a>
        <span class="type">${escapeHtml(type)}</span>
      </div>
      <p class="item-time">${escapeHtml(itemTimeText(item))}</p>
      <p class="item-summary">${escapeHtml(item.summary || t().noSummary)}</p>
    </div>
    <strong class="metric">${escapeHtml(metric)}</strong>
  `;

  const image = row.querySelector("img");
  image?.addEventListener("error", () => {
    const fallback = image.dataset.fallback;
    if (fallback && image.src !== fallback) {
      image.src = fallback;
      image.dataset.fallback = "";
      return;
    }
    image.closest(".item-image")?.classList.add("image-failed");
    image.remove();
  });

  return row;
}

function renderChrome() {
  elements.html.lang = state.lang;
  elements.brandEyebrow.textContent = t().brandEyebrow;
  elements.headlineEyebrow.textContent = t().headlineEyebrow;
  elements.headlineTitle.textContent = t().headlineTitle;
  elements.keywordInput.placeholder = t().keywordPlaceholder;
  elements.refreshButton.textContent = elements.refreshButton.disabled ? t().loading : t().refresh;
  elements.languageButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.lang === state.lang);
  });
}

function metricText(item) {
  if (item.type === "paper") return `${formatNumber(item.votes ?? 0)} votes`;
  return `${formatNumber(item.stars ?? 0)} stars`;
}

function itemTimeText(item) {
  const value = item.type === "paper" ? item.publishedAt : item.createdAt;
  if (!value) return "";
  const duration = elapsedDuration(value);
  const time = formatTime(value);
  return item.type === "paper" ? t().paperAge(duration, time) : t().repoAge(duration, time);
}

function imageUrl(item) {
  return item.imageUrl || "";
}

function typeLabel(item) {
  const raw = item.typeLabel ?? (item.type === "paper" ? "논문" : "프로젝트");
  return t().types[raw] ?? raw;
}

function filterItems(items) {
  if (!state.keyword) return items;
  return items.filter((item) => {
    const haystack = [
      item.title,
      item.summary,
      item.category,
      item.source,
      item.typeLabel,
      ...(item.tags ?? []),
      ...(item.topics ?? []),
      ...(item.authors ?? []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(state.keyword);
  });
}

function renderError(error) {
  renderChrome();
  elements.resultCount.textContent = t().itemCount(0);
  elements.updatedAt.textContent = "-";
  elements.emptyState.hidden = false;
  elements.emptyState.textContent = t().error(error.message);
  elements.emergingList.replaceChildren();
}

function formatTime(value) {
  if (!value) return "-";
  const formatted = new Intl.DateTimeFormat(t().locale, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: t().timeZone,
  }).format(new Date(value));
  return `${formatted} ${t().timeZoneLabel}`;
}

function elapsedDuration(value) {
  const startedAt = new Date(value).getTime();
  if (!Number.isFinite(startedAt)) return "0m";

  const totalMinutes = Math.max(0, Math.floor((Date.now() - startedAt) / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return t().duration({ days, hours, minutes });
}

function formatNumber(value) {
  return new Intl.NumberFormat("en", { notation: value > 9999 ? "compact" : "standard" }).format(value ?? 0);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function t() {
  return copy[state.lang] ?? copy.en;
}
