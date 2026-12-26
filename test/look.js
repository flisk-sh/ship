// The whole of Ship on this computer, to look at: `bun run build && bun test/look.js`, then open the address it prints and sign in.
// login.flisk.si and Fleet are played (local-ship.js), and there are a few projects to look at.
import { newShip } from './local-ship.js';

export function shipToLookAt() {
  const ship = newShip();
  const at = (min) => new Date(Date.now() - min * 60000).toISOString();
  ship.connections.upstash = { hint: '9f3a' };
  ship.pods.push({ id: 'pod-shop', provider: 'upstash', cpu: 2, ram: 4, pricePerHour: 0.1, started: at(12), stopped: null, gone: null, status: 'running' });
  const add = (n, repo, status, log, more = {}) => {
    const id = `00000000000000a${n}`;
    ship.db.run('INSERT INTO projects (id, owner, repo, user_login, user_id, slug, created_at, target) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [id, 'octo', repo, 'newcomer', 7, `${repo}-octo`, at(n * 60), 'fleet']);
    const d = { id: `00000000000000d${n}`, project_id: id, status, log, created_at: at(12), slept: 0, static: 0, ...more };
    ship.db.run(`INSERT INTO deployments (${Object.keys(d).join(', ')}) VALUES (${Object.keys(d).map(() => '?').join(', ')})`, Object.values(d));
    return id;
  };
  const shop = add(1, 'shop', 'live', 'clone octo/shop\nnode app: install and build\nwait for port 3000\nlive', { pod_id: 'pod-shop', url: 'https://pod1.example.test', pod_databases: 'DATABASE_URL' });
  add(2, 'blog', 'live', 'live', { static: 1 });
  const api = add(3, 'api', 'failed', 'clone octo/api\nnode app: install and build\nerror: the build stopped: Cannot find module "./routes"');
  add(4, 'notes', 'stopped', 'live', { slept: 1 });
  return { ...ship, shop, api };
}
if (import.meta.main) console.log(`Ship is at ${shipToLookAt().origin}`);
