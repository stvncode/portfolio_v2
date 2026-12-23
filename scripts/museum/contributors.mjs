// Counts who made this year's Music Assistant pull requests and fetches their portraits, for the contributors' room.
// Run with `npm run museum:contributors`. It reads GitHub through the `gh` CLI and writes nothing there.
//
// It writes src/data/museum-contributors.json, and public/museum/portraits/<login>.webp for the people whose
// portrait hangs in the room, plus a small <login>@96.webp for them and everyone credited on an artwork.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const OUT = join(ROOT, "src/data/museum-contributors.json");
const HISTORY = join(ROOT, "src/data/museum-history.json");
const PORTRAITS = join(ROOT, "public/museum/portraits");

const ORG = "music-assistant";
/** The repositories the museum's features come from. */
const REPOS = ["server", "frontend"];
const YEAR = 2026;
/** Accounts GitHub lists as people but that are automations. */
const BOTS = ["Bot-MArley", "balloobbot", "music-assistant-machine", "musicassistant-bot"];
/** Second accounts, counted with their owner's main one. */
const SECOND_ACCOUNTS = { "marcelveldt-traveling": "marcelveldt", "balloob-travel": "balloob" };
/** How many people get a framed portrait. Everyone else is on the wall of names. */
const FRAMED = 20;
const PORTRAIT_SIZE = 512;
const SMALL_SIZE = 96;
const DAY_MS = 24 * 60 * 60 * 1000;

const QUERY = `query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: 100, after: $cursor, states: MERGED, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes { mergedAt updatedAt author { login __typename } }
    }
  }
}`;

const merged = REPOS.flatMap((repo) => {
  const pulls = mergedIn(repo);
  console.log(`${repo}: ${pulls.length}`);
  return pulls;
});

const people = tally(merged);
const start = Date.UTC(YEAR, 0, 1);
const to = merged.map((pull) => pull.day).sort().at(-1);
const days = Array.from({ length: Math.round((Date.parse(to) - start) / DAY_MS) + 1 }, () => 0);
for (const pull of merged) days[Math.round((Date.parse(pull.day) - start) / DAY_MS)] += 1;

const data = {
  from: `${YEAR}-01-01`,
  to,
  repos: REPOS,
  merged: merged.length,
  days,
  framed: people.slice(0, FRAMED),
  others: people.slice(FRAMED).map(({ login, merged }) => [login, merged]),
};
await savePortraits(data.framed.map((person) => person.login));
writeFileSync(OUT, `${JSON.stringify(data, null, 1)}\n`);
console.log(`${merged.length} pull requests by ${people.length} people in ${REPOS.join(" and ")}.`);

/** The pull requests people got merged into `repo` this year, bots left out. */
function mergedIn(repo) {
  const pulls = [];
  let cursor = null;
  while (true) {
    const page = JSON.parse(
      gh(["api", "graphql", "-f", `query=${QUERY}`, "-F", `owner=${ORG}`, "-F", `name=${repo}`, ...(cursor ? ["-F", `cursor=${cursor}`] : [])]),
    ).data.repository.pullRequests;
    for (const { mergedAt, author } of page.nodes) {
      if (!mergedAt.startsWith(String(YEAR)) || author?.__typename !== "User" || BOTS.includes(author.login)) continue;
      pulls.push({ repo, login: SECOND_ACCOUNTS[author.login] ?? author.login, day: mergedAt.slice(0, 10) });
    }
    // Newest update first: once a page's last update is from before the year, nothing after it was merged in it.
    const last = page.nodes.at(-1);
    if (!page.pageInfo.hasNextPage || last.updatedAt < `${YEAR}-01-01`) return pulls;
    cursor = page.pageInfo.endCursor;
  }
}

/** Everyone with their count, where they worked most, their first day this year and their months, most pull requests first. */
function tally(pulls) {
  const byLogin = new Map();
  for (const pull of pulls) byLogin.set(pull.login, [...(byLogin.get(pull.login) ?? []), pull]);
  return Array.from(byLogin, ([login, own]) => ({
    login,
    merged: own.length,
    repos: countBy(own, (pull) => pull.repo),
    first: own.map((pull) => pull.day).sort()[0],
    months: Array.from({ length: 12 }, (_, month) => own.filter((pull) => Number(pull.day.slice(5, 7)) === month + 1).length),
  })).sort((a, b) => b.merged - a.merged || a.login.localeCompare(b.login));
}

/** [key, count] pairs, highest count first. */
function countBy(items, key) {
  const counts = new Map();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return Array.from(counts).sort((a, b) => b[1] - a[1]);
}

/** Saves the framed people's avatars, and a small one of them and everybody credited in the artworks' histories. */
async function savePortraits(framed) {
  const makers = existsSync(HISTORY) ? Object.values(JSON.parse(readFileSync(HISTORY, "utf8"))).flatMap((history) => history.makers) : [];
  // All of them are here before anything is replaced, so a run that fails leaves the last one whole.
  const avatars = [];
  for (const login of new Set([...framed, ...makers])) {
    const response = await fetch(`https://github.com/${login}.png?size=460`);
    if (!response.ok) throw new Error(`No avatar for ${login}: ${response.status}`);
    avatars.push([login, Buffer.from(await response.arrayBuffer())]);
  }
  rmSync(PORTRAITS, { recursive: true, force: true });
  mkdirSync(PORTRAITS, { recursive: true });
  for (const [login, avatar] of avatars) {
    const image = sharp(avatar).flatten({ background: "#ffffff" });
    if (framed.includes(login)) {
      await image.clone().resize(PORTRAIT_SIZE, PORTRAIT_SIZE).webp({ quality: 85 }).toFile(join(PORTRAITS, `${login}.webp`));
    }
    await image.clone().resize(SMALL_SIZE, SMALL_SIZE).webp({ quality: 80 }).toFile(join(PORTRAITS, `${login}@96.webp`));
  }
}

/** Runs the GitHub CLI and returns what it prints. */
function gh(args) {
  return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}
