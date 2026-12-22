// Sign-in through login.flisk.si (shared file flisk-session.js). The cookies are __Host-flisk_ship and __Host-flisk_ship_state.
import { fliskSession } from './flisk-session.js';

export const auth = fliskSession({ slug: 'ship', days: 7 });
export const LOGIN = /^[A-Za-z0-9-]{1,39}$/;

// The shared file needs the site's address. A copy that does not set it uses the address of the request.
export const siteOf = (env, request) => (env.PUBLIC_ORIGIN ? env : { ...env, PUBLIC_ORIGIN: new URL(request.url).origin });

// { login, id } of a valid, unexpired session, or null.
export async function readAccount(env, request, now = Date.now()) {
  const user = await auth.read(request, siteOf(env, request), now);
  return user ? { login: user.login, id: user.id } : null;
}
export const readSession = async (env, request, now) => (await readAccount(env, request, now))?.login ?? null;
