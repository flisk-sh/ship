// Finds the app in a cloned repo. FIND_APP runs on the pod with Node; src/app-kinds.js says what each answer means.
// Looks at the root package.json and, under a root one, at the folders with a service.json (what `flisk create` writes) and at
// services/*/*. A start script at the root wins. Then the parts that run as plain processes (a service.json with a command):
// a website with the API its service.json names, a website, an API. Then any app to start, then any page to build.
// Then, when nothing says where the app is, the folders people usually put one in (ADR 0039): one app there is run, more are named and
// refused. Last, pages that need no build (ADR 0038).
// A Python or Go server that says how it starts (src/find-server.js) comes before a Dockerfile, and a Dockerfile before a refusal (ADR 0044).
// Answers "<kind> <folder> <API folder, how a server starts, or -> <parts left out>". No single quotes: it is wrapped in them.
import { FIND_SERVER } from './find-server.js';

export const FIND_APP = `const fs = require("fs");
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const pkg = (d) => read(d + "/package.json");
const svc = (d) => read(d + "/service.json") || {};
const ls = (d) => { try { return fs.readdirSync(d).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((n) => d + "/" + n); } catch { return []; } };
const text = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
${FIND_SERVER}
const parts = pkg(".") ? [...ls(".").map((d) => d.slice(2)).filter((d) => svc(d).appType), ...ls("services").flatMap(ls)].filter((d) => /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(d)) : [];
const dirs = pkg(".") ? [".", ...parts] : [];
const page = (d) => pkg(d)?.scripts?.build && fs.existsSync(d + "/index.html");
const starts = (d) => pkg(d)?.scripts?.start;
const local = parts.filter((d) => svc(d).command);
const webs = local.filter((d) => svc(d).appType === "frontend");
const apis = local.filter((d) => svc(d).appType === "backend");
const pairs = webs.flatMap((web) => {
  const uses = [svc(web).backendName, ...[svc(web).dependsOn].flat()];
  return apis.filter((d) => svc(d).appName && uses.includes(svc(d).appName)).map((api) => [web, api]);
});
const pair = pairs.find(([web, api]) => page(web) && starts(api));
const web = webs.find((d) => page(d) || starts(d));
const api = apis.find(starts);
const start = dirs.find(starts);
const site = dirs.find(page);
const say = (kind, dir, other = "-") => console.log([kind, dir, other, local.filter((d) => d !== dir && d !== other).join(",")].join(" ").replace(/( -)? *$/, ""));
if (start === ".") console.log("node .");
else if (pair) say("webapi", ...pair);
else if (pairs.length) page(pairs[0][0]) ? say("otherapi", pairs[0][1]) : say("otherweb", pairs[0][0]);
else if (web) say(page(web) ? "static" : "node", web);
else if (api) say("api", api);
else if (start) say("node", start);
else if (site) say("static", site);
else {
  const usual = [...["web", "frontend", "client", "app", "site", "website", "server", "backend", "api"], ...ls("apps")].filter((d) => /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/.test(d));
  const apps = usual.filter((d) => starts(d) || page(d));
  // A server Ship cannot start. The site beside it would be half an app.
  const servers = [".", ...usual].filter((d) => ["requirements.txt", "pyproject.toml", "go.mod", "Cargo.toml", "Gemfile", "composer.json", "pom.xml"].some((f) => fs.existsSync(d + "/" + f)));
  const all = [...new Set([...apps, ...servers])];
  const source = /<script[^>]+src=.[^>]*[.](tsx?|jsx)\\b/;
  const needsMore = servers.length || usual.some(pkg) || fs.existsSync("Dockerfile") || Object.keys(pkg(".")?.dependencies || {}).length;
  const plain = needsMore ? null : (pkg(".")?.scripts?.build ? [".", "docs"] : [".", "public", "docs"]).find((d) => fs.existsSync(d + "/index.html") && !source.test(text(d + "/index.html")));
  const other = servers.filter((d) => d === "." || !servers.includes("."));
  const own = !apps.length && other.length === 1 ? other[0] : null;
  const guess = own && script(own);
  if (own && server(own)) console.log(server(own));
  else if (fs.existsSync("Dockerfile") && (!apps.length || all.length > 1)) console.log("dockerfile .");
  else if (guess) console.log("python " + own + " " + guess);
  else if (own && (isPython(own) || has(own, "go.mod"))) console.log("noserver " + own + (isPython(own) ? " python" : " go"));
  else if (all.length > 1) console.log("several " + all.join(","));
  else if (apps.length) console.log((starts(apps[0]) ? "node " : "static ") + apps[0]);
  else console.log(plain ? "html " + plain : "none");
}`;
