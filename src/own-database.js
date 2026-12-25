// A database that Ship starts on the pod is lost with the pod (ADR 0014, 0042). The deploy records which addresses Ship made up, so the
// page can say so and ask for a database of the person's own.
import { ENV_FILE } from './pod.js';

export const DATABASE_NAMES = ['DATABASE_URL', 'MONGODB_URI', 'MONGO_URI', 'MONGO_URL'];
// Ship's build adds its own address as a bare NAME=. A secret is written as `export NAME=` (envFile), so it never matches. Names only.
export const podDatabasesCommand = () => `grep -oE '^(${DATABASE_NAMES.join('|')})=' "${ENV_FILE}" 2>/dev/null | tr -d = | sort -u || true`;
export const databaseNames = (text) => String(text ?? '').split(/[\s,]+/).filter((n) => DATABASE_NAMES.includes(n));
