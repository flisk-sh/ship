// Signed-in people for the tests: a session cookie for the origin of the env, or https://ship.test.
import { auth } from '../src/session.js';

export const sessionCookie = (env, person, now = Date.now()) => auth.cookie({ PUBLIC_ORIGIN: 'https://ship.test', ...env }, person, now);
