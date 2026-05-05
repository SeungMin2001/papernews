import { createReadStream, readFileSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { collectBriefing } from "./src/collectors/index.mjs";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(rootDir, "public");
const dataDir = join(rootDir, "data");
const cachePath = join(dataDir, "briefing-cache.json");

loadDotEnv();

const port = Number(process.env.PORT || 5173);

if (process.argv.includes("--refresh")) {
  await refreshCache();
  process.exit(0);
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host}`);

    if (url.pathname === "/api/health") {
      return sendJson(response, { ok: true, app: "PaperNews" });
    }

    if (url.pathname === "/api/briefing") {
      const forceRefresh = url.searchParams.get("refresh") === "1";
      const briefing = await getBriefing({ forceRefresh });
      return sendJson(response, briefing);
    }

    return serveStatic(url.pathname, response);
  } catch (error) {
    sendJson(response, { error: error.message }, 500);
  }
});

server.listen(port, () => {
  console.log(`PaperNews is running at http://localhost:${port}`);
});

async function getBriefing({ forceRefresh = false } = {}) {
  const cached = await readCache();
  if (!forceRefresh && cached && !isCacheStale(cached.generatedAt)) {
    return { ...cached, cache: { hit: true } };
  }

  try {
    return await refreshCache();
  } catch (error) {
    if (cached) {
      return {
        ...cached,
        cache: {
          hit: true,
          stale: true,
          refreshError: error.message,
        },
      };
    }

    throw error;
  }
}

async function refreshCache() {
  await mkdir(dataDir, { recursive: true });
  const briefing = await collectBriefing({ env: process.env });
  await writeFile(cachePath, `${JSON.stringify(briefing, null, 2)}\n`, "utf8");
  return { ...briefing, cache: { hit: false } };
}

async function readCache() {
  try {
    const raw = await readFile(cachePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isCacheStale(generatedAt) {
  if (!generatedAt) return true;
  const ageMs = Date.now() - new Date(generatedAt).getTime();
  return ageMs > 6 * 60 * 60 * 1000;
}

function sendJson(response, body, statusCode = 200) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function serveStatic(pathname, response) {
  const safePathname = pathname === "/" ? "/index.html" : pathname;
  const filePath = normalize(join(publicDir, safePathname));

  if (!filePath.startsWith(publicDir)) {
    response.writeHead(403);
    return response.end("Forbidden");
  }

  try {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) throw new Error("Not a file");
  } catch {
    response.writeHead(404);
    return response.end("Not found");
  }

  response.writeHead(200, {
    "Content-Type": contentType(filePath),
  });
  createReadStream(filePath).pipe(response);
}

function contentType(filePath) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
  };
  return types[extname(filePath)] ?? "application/octet-stream";
}

function loadDotEnv() {
  const envPath = join(rootDir, ".env");
  try {
    const raw = readFileSync(envPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const [key, ...parts] = trimmed.split("=");
      if (process.env[key]) continue;
      process.env[key] = parts.join("=").replace(/^["']|["']$/g, "");
    }
  } catch {
    // .env is optional for public sources.
  }
}
