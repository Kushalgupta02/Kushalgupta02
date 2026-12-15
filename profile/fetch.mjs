import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(__dirname, "config.json");
const DATA_DIR = path.join(__dirname, "data");
const OUTPUT_PATH = path.join(DATA_DIR, "github.json");

const GRAPHQL_ENDPOINT = "https://api.github.com/graphql";

const USER_QUERY = `
query($login: String!, $cursor: String) {
  user(login: $login) {
    followers {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
    repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
  }
}
`;

async function graphqlRequest(token, login, cursor = null) {
  const res = await fetch(GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": `${login}-profile-cards`,
    },
    body: JSON.stringify({
      query: USER_QUERY,
      variables: { login, cursor },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL error ${res.status}: ${body}`);
  }

  const payload = await res.json();
  if (payload.errors?.length) {
    throw new Error(`GraphQL errors: ${JSON.stringify(payload.errors)}`);
  }
  if (!payload.data?.user) {
    throw new Error(`GitHub user "${login}" not found`);
  }
  return payload.data.user;
}

function computeStreaks(days) {
  if (!days.length) {
    return {
      current: { count: 0, start: null, end: null },
      longest: { count: 0, start: null, end: null },
    };
  }

  let longest = { count: 0, start: null, end: null };
  let runCount = 0;
  let runStart = null;

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (runCount === 0) runStart = day.date;
      runCount += 1;
      if (runCount >= longest.count) {
        longest = { count: runCount, start: runStart, end: day.date };
      }
    } else {
      runCount = 0;
      runStart = null;
    }
  }

  // Current streak allows today (last element) to still have 0 commits
  let idx = days.length - 1;
  if (days[idx].contributionCount === 0 && idx > 0) {
    idx -= 1;
  }

  let curCount = 0;
  let curEnd = null;
  let curStart = null;
  while (idx >= 0 && days[idx].contributionCount > 0) {
    if (curEnd === null) curEnd = days[idx].date;
    curStart = days[idx].date;
    curCount += 1;
    idx -= 1;
  }

  return {
    current: { count: curCount, start: curStart, end: curEnd },
    longest,
  };
}

function summarizeLanguages(repoNodes) {
  const totals = new Map();
  let grandTotal = 0;

  for (const repo of repoNodes) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name) continue;
      const color = edge.node?.color || "#8B949E";
      const prev = totals.get(name) || { name, color, bytes: 0 };
      prev.bytes += edge.size;
      totals.set(name, prev);
      grandTotal += edge.size;
    }
  }

  if (grandTotal === 0) return [];

  const sorted = [...totals.values()].sort((a, b) => b.bytes - a.bytes);
  const top = sorted.slice(0, 5);
  const restBytes = sorted.slice(5).reduce((sum, item) => sum + item.bytes, 0);
  if (restBytes > 0) {
    top.push({ name: "Other", color: "#8B949E", bytes: restBytes });
  }

  // Largest-remainder rounding so percentages sum to exactly 100
  const exact = top.map((item) => ({
    ...item,
    raw: (item.bytes / grandTotal) * 100,
    percent: Math.floor((item.bytes / grandTotal) * 100),
  }));
  let remainder = 100 - exact.reduce((s, x) => s + x.percent, 0);
  const order = [...exact].sort((a, b) => (b.raw - b.percent) - (a.raw - a.percent));
  for (let i = 0; i < remainder && i < order.length; i += 1) {
    order[i].percent += 1;
  }

  return exact
    .filter((item) => item.percent > 0)
    .map(({ name, color, bytes, percent }) => ({ name, color, bytes, percent }));
}

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log("No GITHUB_TOKEN found; skipping GitHub fetch. Cards will render with sample data.");
    return;
  }

  const config = JSON.parse(await fs.readFile(CONFIG_PATH, "utf8"));
  const login = config.username;

  const firstPage = await graphqlRequest(token, login, null);
  const allRepos = [...(firstPage.repositories.nodes || [])];
  let pageInfo = firstPage.repositories.pageInfo;

  while (pageInfo?.hasNextPage && pageInfo?.endCursor) {
    const nextPage = await graphqlRequest(token, login, pageInfo.endCursor);
    allRepos.push(...(nextPage.repositories.nodes || []));
    pageInfo = nextPage.repositories.pageInfo;
  }

  const contrib = firstPage.contributionsCollection;
  const calendar = contrib.contributionCalendar;
  const flatDays = (calendar.weeks || []).flatMap((w) => w.contributionDays || []);
  const streaks = computeStreaks(flatDays);

  const totalStars = allRepos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);
  const totalCommits =
    (contrib.totalCommitContributions || 0) + (contrib.restrictedContributionsCount || 0);

  const result = {
    fetchedAt: new Date().toISOString(),
    username: login,
    stats: {
      commits: totalCommits,
      prs: contrib.totalPullRequestContributions || 0,
      issues: contrib.totalIssueContributions || 0,
      stars: totalStars,
      repos: firstPage.repositories.totalCount || allRepos.length,
      followers: firstPage.followers?.totalCount || 0,
    },
    languages: summarizeLanguages(allRepos),
    calendar: {
      totalContributions: calendar.totalContributions || 0,
      weeks: calendar.weeks || [],
      currentStreak: streaks.current,
      longestStreak: streaks.longest,
    },
  };

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(result, null, 2) + "\n", "utf8");
  console.log(`Fetched live GitHub data for ${login} -> ${path.relative(ROOT, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error("Failed to fetch GitHub data:", err.message);
  process.exit(1);
});
