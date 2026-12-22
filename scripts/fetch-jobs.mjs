// ToolJaldi — fetch local India/UAE jobs from Jooble into jobs.json.
// Runs in GitHub Actions 2x/day. Keys come ONLY from repo secrets
// (JOOBLE_UAE_KEY / JOOBLE_IN_KEY) and are never logged or written to disk.
// Free-plan limits are tight, so each run uses very few requests
// (UAE <= 10, India <= 8) and the page reads the cached jobs.json.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "jobs.json");

const ROLES = [
  "accountant",
  "finance executive",
  "facilities coordinator",
  "sales executive",
  "data entry",
  "driver",
  "customer support",
  "admin",
];

const COUNTRIES = [
  {
    country: "uae",
    envKey: "JOOBLE_UAE_KEY",
    envBase: "JOOBLE_UAE_BASE", // test override only; unset in Actions
    base: "https://ae.jooble.org/api/",
    queries: [
      ...ROLES.map((keywords) => ({ keywords, location: "United Arab Emirates" })),
      { keywords: "accountant", location: "Al Ain" },
      { keywords: "facilities coordinator", location: "Dubai" },
    ],
  },
  {
    country: "india",
    envKey: "JOOBLE_IN_KEY",
    envBase: "JOOBLE_IN_BASE",
    base: "https://in.jooble.org/api/",
    queries: ROLES.map((keywords) => ({ keywords, location: "India" })),
  },
];

function cleanText(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function okLink(value) {
  try {
    const url = new URL(String(value ?? ""));
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeJob(raw, country) {
  if (!raw || typeof raw !== "object") return null;
  const title = cleanText(raw.title);
  const link = String(raw.link ?? "").trim();
  if (!title || !okLink(link)) return null;
  const updated = Date.parse(raw.updated ?? "");
  return {
    title,
    company: cleanText(raw.company),
    location: cleanText(raw.location),
    salary: cleanText(raw.salary),
    type: cleanText(raw.type),
    link,
    source: "Jooble",
    country,
    updated: Number.isFinite(updated) ? new Date(updated).toISOString() : null,
  };
}

export function dedupeJobs(jobs) {
  const seen = new Set();
  const out = [];
  const sorted = [...jobs].sort(
    (a, b) => Date.parse(b.updated ?? 0) - Date.parse(a.updated ?? 0),
  );
  for (const job of sorted) {
    const key = `${job.title}|${job.company}|${job.location}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(job);
  }
  return out;
}

async function readExisting() {
  try {
    const parsed = JSON.parse(await readFile(OUT, "utf8"));
    return Array.isArray(parsed?.jobs) ? parsed.jobs : [];
  } catch {
    return [];
  }
}

async function fetchQuery(base, key, query) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(base + encodeURIComponent(key), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keywords: query.keywords, location: query.location, page: 1 }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !Array.isArray(data.jobs)) throw new Error("unexpected response shape");
    return data.jobs;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const existing = await readExisting();
  const kept = [];
  let attempted = 0;
  let succeeded = 0;
  let anyKey = false;

  for (const cfg of COUNTRIES) {
    const key = (process.env[cfg.envKey] ?? "").trim();
    if (!key) {
      console.log(`${cfg.country}: ${cfg.envKey} not set, skipping (keeping existing jobs).`);
      kept.push(...existing.filter((j) => j && j.country === cfg.country));
      continue;
    }
    anyKey = true;
    const base = (process.env[cfg.envBase] ?? "").trim() || cfg.base;
    const fresh = [];
    let countryOk = 0;
    for (const query of cfg.queries) {
      attempted += 1;
      try {
        const rawJobs = await fetchQuery(base, key, query);
        countryOk += 1;
        succeeded += 1;
        for (const raw of rawJobs) {
          const job = normalizeJob(raw, cfg.country);
          if (job) fresh.push(job);
        }
        console.log(`${cfg.country}: "${query.keywords}" in ${query.location} -> ${rawJobs.length} jobs`);
      } catch (err) {
        // Never include the request URL (it contains the key) in logs.
        console.error(`${cfg.country}: "${query.keywords}" in ${query.location} failed: ${err.message}`);
      }
    }
    if (countryOk === 0) {
      console.error(`${cfg.country}: all queries failed, keeping existing jobs for this country.`);
      kept.push(...existing.filter((j) => j && j.country === cfg.country));
    } else {
      kept.push(...fresh);
    }
  }

  if (!anyKey) {
    console.log("No Jooble keys set; jobs.json left unchanged.");
    return;
  }
  if (attempted > 0 && succeeded === 0) {
    console.error("All Jooble queries failed; jobs.json NOT overwritten.");
    process.exitCode = 1;
    return;
  }

  const jobs = dedupeJobs(kept).slice(0, 150);
  const payload = { generatedAt: new Date().toISOString(), jobs };
  await writeFile(OUT, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`Wrote jobs.json with ${jobs.length} jobs (${succeeded}/${attempted} queries ok).`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    console.error(`fetch-jobs failed: ${err.message}`);
    process.exitCode = 1;
  });
}
