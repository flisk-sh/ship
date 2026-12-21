// Runs before each deploy, for short names (<name>.flisk.sh, ADR 0018). Any failure stops the deploy.
// 1. The wildcard route *.flisk.sh/* would run in front of every other site on flisk.sh: Worker custom domains, and sites
//    elsewhere such as cmd.flisk.sh (GitHub Pages). A more specific route with no Worker switches the wildcard off for a host,
//    so every host with a DNS record of its own gets one.
// 2. The name of every site Flisk runs on flisk.si or flisk.sh is reserved, so nobody can take it (ADR 0020).
import { RESERVED_HOSTS } from '../src/reserved.generated.js';

const ZONE = 'flisk.sh', SITES = 'flisk.si';
const HEX = /^[0-9a-f]{32}$/;
// Its custom domains are pages of Founder's customers, not Flisk sites.
const NOT_OURS = 'flisk-founder-short';

const byName = (a, b) => a.localeCompare(b);
const label = (host) => /^([a-z0-9-]+)\.flisk\.(?:si|sh)$/.exec(host)?.[1];
export const reservedFile = (names) => `// Names of Flisk's own sites and repositories, reserved as short names (ADR 0020). Before each deploy
// scripts/keep-hosts.mjs adds the sites that are live then. A name added here by hand stays.
export const RESERVED_HOSTS = ${JSON.stringify([...new Set(names)].sort(byName), null, 2).replace(/"/g, "'").replace(/'\n\]/, "',\n]")};
`;

export async function keepHosts({ token, account, known = RESERVED_HOSTS, fetchImpl = fetch, log = console.log }) {
  if (!HEX.test(account || '')) throw new Error('CLOUDFLARE_ACCOUNT_ID is not an account id');
  const cf = async (path, init = {}) => {
    const r = await fetchImpl(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    const j = await r.json().catch(() => ({}));
    if (!j.success) throw new Error(`${init.method || 'GET'} ${path.split('?')[0]}: ${(j.errors || []).map((e) => e.message).join('; ') || r.status}`);
    return j.result;
  };
  const routesOf = async (name) => {
    const id = (await cf(`/zones?name=${name}`))[0]?.id;
    if (!HEX.test(id || '')) throw new Error(`this token cannot see the zone ${name}`);
    const records = await cf(`/zones/${id}/dns_records?per_page=5000`);
    return { id, patterns: (await cf(`/zones/${id}/workers/routes`)).map((r) => r.pattern), hosts: records.filter((r) => ['A', 'AAAA', 'CNAME'].includes(r.type)).map((r) => r.name) };
  };
  const zone = await routesOf(ZONE), sites = await routesOf(SITES);
  const domains = await cf(`/accounts/${encodeURIComponent(account)}/workers/domains`);

  const own = new Set([...domains.map((d) => d.hostname), ...zone.hosts].filter((h) => h.endsWith(`.${ZONE}`) && !h.includes('*')));
  for (const hostname of own) {
    const pattern = `${hostname}/*`;
    if (zone.patterns.includes(pattern)) { log(`${pattern}: already has its own route`); continue; }
    await cf(`/zones/${zone.id}/workers/routes`, { method: 'POST', body: JSON.stringify({ pattern }) });
    log(`${pattern}: kept out of the wildcard`);
  }

  const customers = new Set(domains.filter((d) => d.service === NOT_OURS).map((d) => d.hostname));
  const hosts = [...[...domains.map((d) => d.hostname), ...zone.hosts, ...sites.hosts].filter((h) => !customers.has(h)), ...[...zone.patterns, ...sites.patterns].map((p) => p.split('/')[0])];
  return [...new Set([...known, ...hosts.map(label).filter(Boolean)])].sort(byName);
}

if (import.meta.main) {
  try {
    const names = await keepHosts({ token: process.env.CLOUDFLARE_API_TOKEN, account: process.env.CLOUDFLARE_ACCOUNT_ID });
    await Bun.write(new URL('../src/reserved.generated.js', import.meta.url), reservedFile(names));
    console.log(`${names.length} names of Flisk sites reserved`);
  } catch (e) {
    console.error(`::error::${String(e.message).replace(/[^\w ./:*?=;-]/g, ' ')}`);
    process.exit(1);
  }
}
