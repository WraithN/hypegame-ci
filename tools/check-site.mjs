// Static checks for the promo site. Zero dependencies, runs in CI and locally:
//   node tools/check-site.mjs
//
// Fails on: missing local assets, absolute local paths, leftover placeholders,
// missing SEO/social tags, and links that are not https.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "site");
const problems = [];
const checked = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(html|css)$/.test(entry.name)) checked.push(full);
  }
}

function read(file) {
  return fs.readFileSync(file, "utf8");
}

walk(root);

const refs = new Map();

for (const file of checked) {
  const text = read(file);
  const rel = path.relative(root, file).replace(/\\/g, "/");
  const found = [];

  if (file.endsWith(".html")) {
    for (const m of text.matchAll(/(?:src|href)="([^"]+)"/g)) found.push(m[1]);
    for (const m of text.matchAll(/content="(https?:\/\/[^"]+)"/g)) found.push(m[1]);
  } else {
    for (const m of text.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)) found.push(m[2].trim());
  }

  for (const ref of found) {
    if (!ref || ref.startsWith("#") || ref.startsWith("data:")) continue;
    if (ref.startsWith("//")) {
      problems.push(`${rel}: protocol-relative URL not allowed: ${ref}`);
      continue;
    }
    if (/^(https?|mailto):/.test(ref)) {
      if (ref.startsWith("http://")) problems.push(`${rel}: insecure http link: ${ref}`);
      if (/localhost|127\.0\.0\.1|file:\/\//.test(ref)) problems.push(`${rel}: local URL shipped: ${ref}`);
      continue;
    }
    if (/^(file:|oc-preview:)/.test(ref)) {
      problems.push(`${rel}: local file reference: ${ref}`);
      continue;
    }
    if (ref.startsWith("/")) {
      problems.push(`${rel}: root-absolute path breaks a project Pages URL: ${ref}`);
      continue;
    }
    const target = path.resolve(path.dirname(file), ref.split("#")[0].split("?")[0]);
    if (!fs.existsSync(target)) problems.push(`${rel}: missing asset ${ref}`);
    else refs.set(rel, (refs.get(rel) || 0) + 1);
  }

  if (/TODO|FIXME|example\.com|lorem ipsum/i.test(text)) {
    problems.push(`${rel}: placeholder text left in the file`);
  }
  if (text.includes("\uFFFD")) problems.push(`${rel}: contains a replacement character (bad encoding)`);
}

const index = read(path.join(root, "index.html"));
const required = [
  [/<title>[^<]{15,}<\/title>/, "title"],
  [/name="description" content="[^"]{40,}"/, "meta description"],
  [/name="viewport"/, "viewport meta"],
  [/name="robots" content="noindex,follow"/, "robots noindex,follow"],
  [/rel="canonical" href="https:\/\/www\.playhypegames\.com\/"/, "canonical to the game site"],
  [/property="og:title"/, "og:title"],
  [/property="og:description"/, "og:description"],
  [/property="og:image" content="https:\/\//, "absolute og:image"],
  [/name="twitter:card"/, "twitter card"],
  [/<h1[ >]/, "h1"]
];

for (const [re, label] of required) {
  if (!re.test(index)) problems.push(`index.html: missing ${label}`);
}

const og = index.match(/property="og:image" content="([^"]+)"/);
if (og) {
  const local = og[1].replace(/^https:\/\/[^/]+\/hypegame-ci\//, "");
  if (!fs.existsSync(path.join(root, local))) problems.push(`index.html: og:image does not exist locally (${local})`);
}

const html = fs.readdirSync(root).filter((f) => f.endsWith(".html"));
if (!html.includes("index.html")) problems.push("site/index.html is missing");
if (!fs.existsSync(path.join(root, "robots.txt"))) problems.push("site/robots.txt is missing");

const size = checked
  .map((f) => fs.statSync(f).size)
  .reduce((a, b) => a + b, 0);

if (problems.length) {
  console.error(`check-site: ${problems.length} problem(s)\n`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

console.log(`check-site: ${checked.length} file(s), ${refs.size} with local assets, ok`);
console.log(`check-site: ${html.length} page(s), ${Math.round(size / 1024)} KB of html+css`);
