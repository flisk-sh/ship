// Why an app that was started does not answer on PORT, asked on the pod itself (ADR 0037).
import { APP_DIR, PORT, UP_LOG, logCommand } from './pod.js';

// Prints "UP" or "GONE" (is a process of the app left?), then the ports the app listens on, then a line "LOG" and the app's log.
// The app's processes are those that work inside its folder, so a database or the provider's own tools are not taken for it.
const LOOK = `import os
app = os.path.realpath(os.path.expandvars("${APP_DIR}"))
ports = {}
for f in ("/proc/net/tcp", "/proc/net/tcp6"):
    try:
        for line in open(f).read().splitlines()[1:]:
            p = line.split()
            if p[3] == "0A": ports["socket:[" + p[9] + "]"] = int(p[1].split(":")[-1], 16)
    except OSError: pass
up, mine = False, set()
for pid in filter(str.isdigit, os.listdir("/proc")):
    try:
        cwd = os.readlink("/proc/" + pid + "/cwd")
        if cwd != app and not cwd.startswith(app + "/"): continue
        up = True
        for fd in os.listdir("/proc/" + pid + "/fd"):
            try: mine.add(ports.get(os.readlink("/proc/" + pid + "/fd/" + fd)))
            except OSError: pass
    except OSError: pass
print("UP" if up else "GONE", *sorted(mine - {None}))`;
export const whyDownCommand = () => `cd /; echo ${btoa(LOOK)} | base64 -d | python3 -; echo LOG; ${logCommand(UP_LOG)}`;

/** One sentence for the person, then the app's log. `answer` is the last HTTP code, 000 for none; `seen` is what the command printed. */
export function downReason(answer, seen) {
  const [, state, list, log] = /^(UP|GONE)([ \d]*)\nLOG\n?([^]*)$/.exec(seen) || [null, '', '', ''];
  const ports = list.split(' ').filter(Boolean);
  const said = log.trim() ? `: ${log.trim()}` : '';
  if (/^5\d\d$/.test(answer)) return `the app runs, but answers with a server error (HTTP ${answer})${said}`;
  if (ports.length && !ports.includes(String(PORT))) return `the app listens on port ${ports.join(' and ')}, not on the one Ship gives it. Let it read the port from the PORT environment variable (it is ${PORT})${said && `\n${log.trim()}`}`;
  if (state === 'GONE') return `the app stopped while it was starting${said}`;
  return `the app did not answer on port ${PORT} in time${said}`;
}
