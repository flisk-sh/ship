// Does Flisk itself use this name right now? Asked at the moment somebody wants it, because Flisk makes new repositories
// every day and the reserved list is renewed only by a deploy (ADR 0025).
import { isFliskSite } from './short-name.js';

const ORG = 'https://api.github.com/orgs/flisk-sh/repos?type=public&per_page=100&page=';
const PAGES = 10;

async function github(env, url, fetchImpl) {
  const ask = (headers) => fetchImpl(url, { headers: { 'user-agent': 'flisk-ship', accept: 'application/vnd.github+json', ...headers }, signal: AbortSignal.timeout(5000) });
  const res = await ask(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {});
  // An expired token must not stop the check: public repositories can be read without one.
  return res.status === 401 && env.GITHUB_TOKEN ? ask({}) : res;
}

// 'free', a sentence that says why not, or null when GitHub or DNS did not answer (never treated as free).
export async function fliskUses(env, name, fetchImpl = fetch) {
  if (isFliskSite(name)) return `Flisk uses the name ${name}.`;
  try {
    const [repo, dns] = await Promise.all([
      github(env, `https://api.github.com/repos/flisk-sh/${encodeURIComponent(name)}`, fetchImpl),
      fetchImpl(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}.flisk.si&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) }),
    ]);
    if (repo.status === 200) return `Flisk has a project called ${name}.`;
    if (repo.status !== 404 || !dns.ok) return null;
    const answer = await dns.json();
    if (answer.Status === 3 || (answer.Status === 0 && !answer.Answer?.length)) return 'free';
    return answer.Status === 0 ? `${name}.flisk.si exists already.` : null;
  } catch {
    return null;
  }
}

// The names of all public flisk-sh repositories, or null when GitHub did not answer. For the approver's page.
export async function fliskRepos(env, fetchImpl = fetch) {
  const names = new Set();
  try {
    for (let page = 1; page <= PAGES; page++) {
      const res = await github(env, ORG + page, fetchImpl);
      if (!res.ok) return null;
      const list = await res.json();
      for (const r of list) names.add(String(r.name).toLowerCase());
      if (list.length < 100) return names;
    }
    return names;
  } catch {
    return null;
  }
}
