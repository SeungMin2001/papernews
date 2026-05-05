# PaperNews

Discover newly rising AI papers and GitHub repositories from the last 3 days.

![PaperNews preview](./docs/preview.png)

PaperNews is a local trend dashboard for catching fresh AI papers, code releases, and research projects before they fully hit the mainstream.

It combines signals from Hugging Face Papers and GitHub, then ranks new items with a strong emphasis on early GitHub stars and paper votes.

## Quick Start

```bash
git clone https://github.com/SeungMin2001/papernews.git
cd papernews
npm start
```

Open:

```text
http://localhost:5173
```

No build step or database is required for the MVP.

## Why PaperNews?

AI researchers and developers often check multiple places every morning:

- Hugging Face Papers
- GitHub Trending
- arXiv links
- new paper repositories
- README demos and screenshots

PaperNews turns that routine into one focused feed:

> What new AI paper, repo, or research project started gaining attention in the last 3 days?

## Features

- Rising AI papers and repositories from the last 3 days
- GitHub repositories ranked strongly by star count
- Hugging Face paper trend ingestion
- README-based repository preview images
- Paper thumbnails from Hugging Face when available
- Dynamic launch-age display
- English and Korean UI
- Local-first Node.js app
- Optional API keys for higher rate limits

## Requirements

- Node.js 18 or higher
- Internet access for public Hugging Face and GitHub API calls

Check your Node.js version:

```bash
node --version
```

## Optional API Keys

PaperNews works without tokens for basic public data, but a GitHub token is recommended for better rate limits and README image extraction.

Create a `.env` file:

```bash
cp .env.example .env
```

Then fill in only what you need:

```bash
GITHUB_TOKEN=
HF_TOKEN=
ARTIFICIAL_ANALYSIS_API_KEY=
PORT=5173
```

## Refresh Data

The app stores a local cache in:

```text
data/briefing-cache.json
```

Manual refresh:

```bash
npm run refresh
```

From the UI, click `Refresh` to collect fresh data again.

## Data Sources

- Hugging Face Papers: recent daily trending papers from the last 3 days, filtered against the previous comparison window.
- GitHub Search API: AI and paper-related repositories created within the last 3 days.
- GitHub repository README files: used to find real project screenshots, demos, and preview images.
- Artificial Analysis: optional model ranking API support when `ARTIFICIAL_ANALYSIS_API_KEY` is configured.

## How Ranking Works

PaperNews collects recent candidates from public sources and ranks them by early traction.

For GitHub repositories, it focuses on repositories created within the last 3 days and gives strong weight to star count.

For Hugging Face papers, it checks recent daily paper lists and filters out papers that were already present in the previous comparison window.

## Repository Setup

Recommended repository name:

```text
papernews
```

Recommended GitHub description:

```text
Discover newly rising AI papers and GitHub repos from the last 3 days.
```

Recommended topics:

```text
ai
papers
arxiv
huggingface
github-trending
research
llm
machine-learning
daily-news
developer-tools
```

## Roadmap

- Star-per-hour ranking
- Better paper-to-repository matching
- Daily email digest
- Personalized keyword tracking
- Public hosted demo
- Model leaderboard integration

## Contributing

Ideas, issues, and pull requests are welcome.

If PaperNews helps you discover interesting AI work faster, please consider giving the repo a star.
