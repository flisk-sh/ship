// The North Star of Flisk Platform (ADR 0058): how many apps people outside Flisk put online or updated in the last finished week.
// Anyone may read the number. It says nothing about whose apps they are.
const DAY_MS = 24 * 3600 * 1000;
const KEEP_MS = 3600 * 1000;
// Our own accounts, and our own repositories: the starter page of the platform is one, and a copy of it is not yet an app of the person.
const OUR_PEOPLE = ['odykyi'];
const OUR_ORG = 'flisk-sh';
// `stopped` and `replaced` follow only on `live`. A deploy that a visit started (`woken`) is an app waking up, not somebody's work.
const WAS_ONLINE = "('live', 'stopped', 'replaced')";

/** The last whole week, Monday to Monday in UTC: { from, to } as ISO times. */
export function lastWeek(now) {
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS;
  return { from: new Date(monday - 7 * DAY_MS).toISOString(), to: new Date(monday).toISOString() };
}

// One look at the table an hour for each running copy of the Worker, however often the address is opened.
const kept = new WeakMap();

export async function northStar(env, now = Date.now()) {
  const { from, to } = lastWeek(now);
  const old = kept.get(env.DB);
  if (old?.from === from && now - old.at < KEEP_MS) return old.answer;
  const { apps } = await env.DB.prepare(`SELECT COUNT(DISTINCT p.id) AS apps FROM deployments d JOIN projects p ON p.id = d.project_id
    WHERE d.created_at >= ? AND d.created_at < ? AND d.woken = 0 AND d.status IN ${WAS_ONLINE}
    AND p.target <> 'practice' AND lower(p.owner) <> ? AND lower(p.user_login) NOT IN (${OUR_PEOPLE.map(() => '?').join(', ')})`)
    .bind(from, to, OUR_ORG, ...OUR_PEOPLE).first();
  const answer = { from, to, apps };
  kept.set(env.DB, { from, at: now, answer });
  return answer;
}
