#!/usr/bin/env node
/**
 * Old site addresses (word of the founder 02.12.2026: «Старые адреса приложения. Нужно закрывать, удалять, они не нужны»).
 * Run only by .github/workflows/eas-hosting.yml (by hand, from main, environment `release` — EXPO_TOKEN).
 *
 *   node scripts/easHosting.cjs list
 *     every project of the token's accounts: its subdomain and its aliases (name → URL) — into the log, nothing changes.
 *   node scripts/easHosting.cjs delete "<project full name>:<alias>,<project full name>:<alias>"
 *     deletes exactly those aliases (the deployments stay). The production site gorix.expo.app is never touched:
 *     an alias whose URL is the production address, or an empty name, is refused before any call.
 *   node scripts/easHosting.cjs delete-deployment "<project full name>:<deployment id>"
 *     deletes one old deployment (#3377: the copy of 14.11 that octodex.expo.app still serves). Refused when an alias of
 *     it is the production address, when it is the project's newest deployment, or when its page loads the same app
 *     bundle that https://gorix.expo.app serves now (it would be the live site). The name stays reserved at Expo.
 *     The deployment is looked up among ALL the project's deployments (page by page), not only the last 30.
 *   node scripts/easHosting.cjs find-deployment "<YYYY-MM-DD> <https://address>"
 *     pages through all the deployments; prints those created that day with their app bundle, and marks the one whose
 *     bundle is the one the address serves now (#3377: which deployment octodex.expo.app still shows). Nothing changes.
 */
"use strict";

const API = "https://api.expo.dev/graphql";
/** The production site — never deleted, whatever the input says. */
const PROTECTED_URLS = ["https://gorix.expo.app", "https://gorix.expo.app/"];
const PRODUCTION = "https://gorix.expo.app";

/** "@owner/app:alias, @owner/app:other" → [{ app, alias }]; a bad item throws (nothing is deleted on a typo). */
function parseTargets(text) {
  const items = String(text || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!items.length) throw new Error("no aliases given");
  return items.map((item) => {
    const i = item.lastIndexOf(":");
    const app = i > 0 ? item.slice(0, i).trim() : "";
    const alias = i > 0 ? item.slice(i + 1).trim() : "";
    if (!/^@[\w.-]+\/[\w.-]+$/.test(app)) throw new Error(`«${item}»: the project must be @owner/slug`);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(alias)) throw new Error(`«${item}»: the alias must be a lowercase name`);
    return { app, alias };
  });
}

/** "@owner/slug:id" → { app, id }; anything else throws. */
function parseDeployment(text) {
  const item = String(text || "").trim();
  const i = item.lastIndexOf(":");
  const app = i > 0 ? item.slice(0, i).trim() : "";
  const id = i > 0 ? item.slice(i + 1).trim() : "";
  if (!/^@[\w.-]+\/[\w.-]+$/.test(app)) throw new Error(`«${item}»: the project must be @owner/slug`);
  if (!/^[a-z0-9]+$/.test(id)) throw new Error(`«${item}»: the deployment id is the part after «--» in its URL`);
  return { app, id };
}

/** The app bundle a page loads (`_expo/static/js/web/entry-<hash>.js`), or null. */
function entryOf(html) {
  const m = /_expo\/static\/js\/web\/entry-[a-f0-9]+\.js/.exec(String(html || ""));
  return m ? m[0] : null;
}

/** May this deployment be deleted? `newest` — the project's newest one; `liveEntry` — what gorix.expo.app loads now. */
function refuseDeployment(dep, { newest, liveEntry, depEntry }) {
  if ((dep.aliases || []).some((a) => PROTECTED_URLS.includes(String(a.url || "")))) return "the production site points at it";
  if (newest) return "it is the project's newest deployment";
  if (!liveEntry) return "the live site's bundle is unknown — refusing to guess";
  if (depEntry && depEntry === liveEntry) return "it serves the same bundle as gorix.expo.app (the live site)";
  return null;
}

/** May this alias be deleted? Never the production address, never an empty name. */
function refuseReason(alias) {
  if (!alias || !alias.aliasName) return "an alias without a name (production) is never deleted";
  const url = String(alias.url || "");
  if (PROTECTED_URLS.includes(url)) return `${url} is the production site — never deleted`;
  return null;
}

async function gql(query, variables) {
  const token = process.env.EXPO_TOKEN;
  if (!token) throw new Error("EXPO_TOKEN is not set");
  const res = await fetch(API, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) throw new Error(`Expo API: ${res.status} ${JSON.stringify(body.errors || body)}`);
  return body.data;
}

const LIST = `query {
  meActor {
    accounts {
      name
      appsPaginated(first: 50) {
        edges { node {
          id fullName
          devDomainName { name }
          workerDeploymentAliases(first: 50) { edges { node { aliasName url } } }
          workerDeployments(first: 30) { edges { node { deploymentIdentifier url createdAt aliases { aliasName url } } } }
        } }
      }
    }
  }
}`;

async function projects() {
  const data = await gql(LIST);
  if (!data || !data.meActor) throw new Error("Expo API: the token sees no actor (wrong or expired EXPO_TOKEN)");
  const out = [];
  for (const acc of data.meActor.accounts) {
    for (const { node } of acc.appsPaginated.edges) {
      out.push({
        id: node.id,
        fullName: node.fullName,
        subdomain: node.devDomainName ? node.devDomainName.name : null,
        aliases: node.workerDeploymentAliases.edges.map((e) => e.node),
        deployments: node.workerDeployments.edges.map((e) => e.node),
      });
    }
  }
  return out;
}

async function list() {
  const all = await projects();
  for (const p of all) {
    console.log(`${p.fullName}  subdomain=${p.subdomain || "—"}  ${p.subdomain ? `https://${p.subdomain}.expo.app` : ""}`);
    if (!p.aliases.length) console.log("    (no aliases)");
    for (const a of p.aliases) console.log(`    alias ${a.aliasName || "(production)"} → ${a.url}`);
    for (const d of p.deployments)
      console.log(`    deployment ${d.deploymentIdentifier} ${d.createdAt} ${d.url}${(d.aliases || []).map((a) => ` [${a.url}]`).join("")}`);
  }
  const count = all.reduce((n, p) => n + p.aliases.filter((a) => a.aliasName).length, 0);
  console.log(`aliases in all: ${count} (the Free plan allows 5)`);
}

async function remove(text) {
  const targets = parseTargets(text);
  const all = await projects();
  // check every target first: one unknown or protected name and nothing is deleted
  const plan = targets.map(({ app, alias }) => {
    const p = all.find((x) => x.fullName === app);
    if (!p) throw new Error(`project ${app} not found among: ${all.map((x) => x.fullName).join(", ")}`);
    const a = p.aliases.find((x) => x.aliasName === alias);
    if (!a) throw new Error(`${app} has no alias «${alias}» (has: ${p.aliases.map((x) => x.aliasName).join(", ") || "none"})`);
    const why = refuseReason(a);
    if (why) throw new Error(`${app}:${alias} — ${why}`);
    return { appId: p.id, app, alias, url: a.url };
  });
  for (const t of plan) {
    await gql(
      "mutation($appId: ID!, $aliasName: WorkerDeploymentIdentifier) { deployments { deleteAlias(appId: $appId, aliasName: $aliasName) { aliasName id } } }",
      { appId: t.appId, aliasName: t.alias },
    );
    console.log(`deleted ${t.app}:${t.alias} (${t.url})`);
  }
}

/** "2026-11-14 https://octodex.expo.app" → { day, url }; anything else throws. */
function parseFind(text) {
  const [day, url, extra] = String(text || "").trim().split(/\s+/);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "")) throw new Error("find-deployment: «YYYY-MM-DD https://address»");
  if (!/^https:\/\/[a-z0-9.-]+\.expo\.app\/?$/.test(url || "") || extra) throw new Error("find-deployment: the address must be https://<name>.expo.app");
  return { day, url };
}

const DEPLOYMENTS = `query($appId: String!, $after: String) {
  app { byId(appId: $appId) {
    workerDeployments(first: 50, after: $after) {
      pageInfo { hasNextPage endCursor }
      edges { node { deploymentIdentifier url createdAt aliases { aliasName url } } }
    }
  } }
}`;

/** Every deployment of the project, newest first (the API pages by 50). */
async function allDeployments(appId) {
  const out = [];
  let after = null;
  for (let i = 0; i < 200; i++) {
    const data = await gql(DEPLOYMENTS, { appId, after });
    const conn = data.app.byId.workerDeployments;
    out.push(...conn.edges.map((e) => e.node));
    if (!conn.pageInfo.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function page(url) {
  const res = await fetch(url, { redirect: "follow" });
  return res.ok ? res.text() : "";
}

async function removeDeployment(text) {
  const { app, id } = parseDeployment(text);
  const all = await projects();
  const p = all.find((x) => x.fullName === app);
  if (!p) throw new Error(`project ${app} not found among: ${all.map((x) => x.fullName).join(", ")}`);
  const sorted = await allDeployments(p.id);
  const dep = sorted.find((d) => d.deploymentIdentifier === id);
  if (!dep) throw new Error(`${app} has no deployment «${id}» among its ${sorted.length}`);
  const liveEntry = entryOf(await page(PRODUCTION));
  const depEntry = entryOf(await page(dep.url));
  const why = refuseDeployment(dep, { newest: sorted[0] === dep, liveEntry, depEntry });
  if (why) throw new Error(`${app}:${id} — ${why}`);
  await gql("mutation($appId: ID!, $id: ID!) { deployments { deleteWorkerDeploymentByIdentifier(appId: $appId, deploymentIdentifier: $id) { id } } }", {
    appId: p.id,
    id,
  });
  console.log(`deleted deployment ${app}:${id} (${dep.url}, ${dep.createdAt})`);
  const after = entryOf(await page(PRODUCTION));
  if (after !== liveEntry) throw new Error(`gorix.expo.app changed after the delete (${liveEntry} → ${after}) — check the site now`);
  console.log(`gorix.expo.app still serves ${after}`);
}

async function findDeployments(text) {
  const { day, url } = parseFind(text);
  const want = entryOf(await page(url));
  console.log(`${url} serves ${want || "no app bundle"}`);
  for (const p of await projects()) {
    const all = await allDeployments(p.id);
    const that = all.filter((d) => String(d.createdAt).startsWith(day));
    console.log(`${p.fullName}: ${all.length} deployments, ${that.length} on ${day}`);
    for (const d of that) {
      const e = entryOf(await page(d.url));
      const mark = want && e === want ? "  ← SAME BUNDLE AS " + url : "";
      console.log(`    ${d.deploymentIdentifier} ${d.createdAt} ${d.url} ${e || "—"}${mark}`);
    }
  }
}

module.exports = { parseTargets, refuseReason, parseDeployment, parseFind, entryOf, refuseDeployment, PROTECTED_URLS };

if (require.main === module) {
  const [mode, arg] = process.argv.slice(2);
  const run =
    mode === "list"
      ? list()
      : mode === "delete"
        ? remove(arg)
        : mode === "delete-deployment"
          ? removeDeployment(arg)
          : mode === "find-deployment"
            ? findDeployments(arg)
            : Promise.reject(new Error("mode: list | delete | delete-deployment | find-deployment"));
  run.catch((e) => {
    console.error(`::error::${e.message}`);
    process.exit(1);
  });
}
