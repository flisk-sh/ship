// One Fleet pod during a deploy: run a step, run a long job in the background, stop the pod.
// Every failure is thrown as a step error (`{ step: true }`) whose message says what failed and why,
// so deploy() and the app kinds never repeat the error, exit-code and polling handling.

export const STOPPED = [200, 404, 410];

// Where things live on a pod. The app is cloned to APP_DIR and answers on PORT; the env file holds secrets
// (mode 600) and is read before every build and start, so values survive a wake-up.
export const PORT = 3000;
export const APP_DIR = '$HOME/app';
export const ENV_FILE = '$HOME/.ship.env';
export const PATH_EXPORT = 'export PATH=$HOME/.local/bin:$HOME/.bun/bin:$PATH';
export const LOAD_ENV = `if [ -f "${ENV_FILE}" ]; then set -a; . "${ENV_FILE}"; set +a; fi`;

// Git, flisk and builds write errors to stderr, so show both streams, newest lines last.
export const output = (data) => [data?.stderr, data?.stdout].map((s) => String(s ?? '').trim()).filter(Boolean).join('\n').slice(-300);
export const fail = (msg) => Object.assign(new Error(msg), { step: true });

// Fleet answers one call in under about 100 seconds (Cloudflare cuts longer ones, HTTP 524), and a build is slower.
// So a long job runs in the background on the pod, and short calls poll it. The script goes in as base64, so quoting cannot break it.
export const jobStartCommand = (name, script) => {
  const b64 = btoa(`${script}\n`);
  return `rm -f /tmp/${name}.exit; echo ${b64} | base64 -d > /tmp/${name}.sh && (nohup sh -c 'sh /tmp/${name}.sh > /tmp/${name}.log 2>&1; echo $? > /tmp/${name}.exit' > /dev/null 2>&1 &)`;
};
// Prints DONE:<exit code> when the job has finished, RUNNING while it has not, then the end of its log.
export const jobStatusCommand = (name) => `if [ -f /tmp/${name}.exit ]; then echo DONE:$(cat /tmp/${name}.exit); else echo RUNNING; fi; tail -c 300 /tmp/${name}.log 2>/dev/null`;

export function podSession({ fleet, id, sleep, jobPollMs = 6000 }) {
  // A command that must succeed. `what` names it in the error: "<what> failed: <output>".
  const step = async (command, what, timeout) => {
    const r = await (timeout === undefined ? fleet.run(id, command) : fleet.run(id, command, timeout));
    if (r.error || (r.data?.exitCode ?? 0) !== 0) throw fail(`${what} failed: ${r.error || output(r.data)}`);
    return r.data;
  };
  // A command whose trimmed stdout is the answer; a failed call reads as empty.
  const read = async (command) => String((await fleet.run(id, command)).data?.stdout ?? '').trim();
  // A background job: start it, poll up to `polls` times, return the end of its log. Throws when it cannot start,
  // runs out of polls, or exits non-zero: "<what> failed to start", "<what> did not finish in time", "<what> failed: <log>".
  const job = async (name, script, what, polls) => {
    const began = await fleet.run(id, jobStartCommand(name, script));
    if (began.error || (began.data?.exitCode ?? 0) !== 0) throw fail(`${what} failed to start: ${began.error || output(began.data)}`);
    for (let i = 0; i < polls; i++) {
      await sleep(jobPollMs);
      const out = String((await fleet.run(id, jobStatusCommand(name))).data?.stdout ?? '');
      const m = /^DONE:(\d+)/m.exec(out);
      if (!m) continue;
      const tail = out.replace(/^DONE:\d+\n?/, '').trim();
      if (Number(m[1]) !== 0) throw fail(`${what} failed: ${tail}`);
      return tail;
    }
    throw fail(`${what} did not finish in time`);
  };
  // Tried twice: a pod left running keeps billing. Returns the line for the log.
  const stop = async () => {
    let s = { status: 0 };
    for (let i = 0; i < 2 && !STOPPED.includes(s.status); i++) s = await fleet.stop(id).catch(() => ({ status: 0 }));
    return `stop pod ${id}: ${STOPPED.includes(s.status) ? 'stopped' : `fleet answered ${s.status}`}`;
  };
  return { id, step, read, job, stop };
}
