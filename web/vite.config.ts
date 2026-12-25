import { mergeConfig } from 'vite';
import { portalVite } from './kit/vite.ts';

// The pages are drawn here; the API is Ship's own Worker (../src). `bun run dev` shows them signed out: test/look.js at the root runs the
// whole of Ship on this computer.
//
// The files get a folder of their own name. Cloudflare answers a static file by its path on every host of this Worker, and the hosts of
// the apps people deployed are among them: /assets/ is theirs (docs/adr/0046).
const nothing = async () => Response.json({ error: 'not signed in' }, { status: 401 });
export default mergeConfig(portalVite({ handle: nothing }), { build: { assetsDir: '_ship' } });
