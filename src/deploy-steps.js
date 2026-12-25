// Where a deploy is, read from its log, for the steps on the page. The server reads the whole log: the page gets only
// the last lines, and a long build error pushes the earlier ones out.
// Steps: 0 start a machine, 1 get the code, 2 build, 3 go online.
const MARKS = [
  [3, /^(start the app$|wait for port |upload site to ship|serve |Sevalla build done$)/],
  [2, /^(node app: |python app: |go app: |dockerfile: |build jekyll site|static site: |web and api: |api: |flisk up$|start Sevalla deployment$)/],
  [1, /^clone /],
];

export function deployStep(log) {
  let step = 0;
  for (const line of String(log || '').split('\n')) {
    // What follows an error is the app's own output, which may look like one of ours.
    // An error after the clone that is not about the clone: the code is there, and it could not be built or run.
    if (line.startsWith('error: ')) return step === 1 && !line.startsWith('error: clone ') ? 2 : step;
    for (const [n, mark] of MARKS) if (n > step && mark.test(line)) step = n;
  }
  return step;
}

// The first line of what went wrong, short enough for a heading. The rest is in the log.
export function deployError(log) {
  const line = /(?:^|\n)error: ([^\n]+)/.exec(String(log || ''))?.[1];
  return line ? (line.length > 300 ? `${line.slice(0, 299)}…` : line) : null;
}
