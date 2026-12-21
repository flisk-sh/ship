// Runs before each deploy. The wildcard route *.flisk.sh/* (short names, ADR 0018) would run in front of every custom domain
// on flisk.sh. A more specific route with no Worker switches the wildcard off for that host, so each custom domain gets one.
// Any failure stops the deploy: going on could put Ship in front of mcp.flisk.sh.
const ZONE = 'flisk.sh';

export async function keepHosts({ token, account, fetchImpl = fetch, log = console.log }) {
  const cf = async (path, init = {}) => {
    const r = await fetchImpl(`https://api.cloudflare.com/client/v4${path}`, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } });
    const j = await r.json().catch(() => ({}));
    if (!j.success) throw new Error(`${init.method || 'GET'} ${path.split('?')[0]}: ${(j.errors || []).map((e) => e.message).join('; ') || r.status}`);
    return j.result;
  };
  const zone = (await cf(`/zones?name=${ZONE}`))[0];
  if (!zone) throw new Error(`this token cannot see the zone ${ZONE}`);
  const hosts = (await cf(`/accounts/${account}/workers/domains?zone_id=${zone.id}`)).map((d) => d.hostname).filter((h) => h.endsWith(`.${ZONE}`));
  const have = new Set((await cf(`/zones/${zone.id}/workers/routes`)).map((r) => r.pattern));
  for (const host of hosts) {
    const pattern = `${host}/*`;
    if (have.has(pattern)) { log(`${pattern}: already has its own route`); continue; }
    await cf(`/zones/${zone.id}/workers/routes`, { method: 'POST', body: JSON.stringify({ pattern }) });
    log(`${pattern}: kept out of the wildcard`);
  }
  return hosts;
}

if (import.meta.main) {
  await keepHosts({ token: process.env.CLOUDFLARE_API_TOKEN, account: process.env.CLOUDFLARE_ACCOUNT_ID })
    .catch((e) => { console.error(`::error::${e.message}`); process.exit(1); });
}
