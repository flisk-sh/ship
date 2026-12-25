// Finds how a Python or Go app starts (ADR 0044). Runs on the pod as a part of FIND_APP (src/find-app.js), after `fs` and `text`.
// No single quotes: it is wrapped in them.
//   python(dir)       how the app starts, for PYTHON_START in src/server-apps.js: "<kind>:<folder>:<module or file>[:<name>]", or null
//   script(dir)       the same for a main.py or app.py that says nothing about being a server: a guess, tried last
//   go(dir)           the folder of the one main package, or null
export const FIND_SERVER = String.raw`
const SAFE = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;
const has = (d, ...names) => names.some((n) => fs.existsSync(d + "/" + n));
const names = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => SAFE.test(e.name)).sort((a, b) => (a.name < b.name ? -1 : 1)); } catch { return []; } };
const folders = (d) => names(d).filter((e) => e.isDirectory() && !["node_modules", "venv", "vendor", "tests", "test", "docs"].includes(e.name)).map((e) => e.name);
const isPython = (d) => has(d, "requirements.txt", "pyproject.toml");
const USUAL = ["streamlit_app", "Home", "main", "app", "server", "api", "asgi", "wsgi", "application", "run", "index"];
const sources = (d) => {
  const all = names(d).filter((e) => e.isFile() && /^[A-Za-z_][A-Za-z0-9_]*[.]py$/.test(e.name)).map((e) => e.name.slice(0, -3));
  return [...USUAL.filter((n) => all.includes(n)), ...all.filter((n) => !USUAL.includes(n) && !/^(test_.*|.*_test|conftest|setup)$/.test(n))];
};
const python = (d) => {
  if (!isPython(d)) return null;
  const settings = (sub) => /DJANGO_SETTINGS_MODULE["\s,]+([A-Za-z_][A-Za-z0-9_.]*)/.exec(text(d + "/" + sub + "/manage.py").replaceAll("\x27", "\""))?.[1];
  const django = [".", ...folders(d)].find(settings);
  if (/^web:/m.test(text(d + "/Procfile"))) return "procfile:" + (django || ".") + ":" + (django ? settings(django) : "-");
  if (django) return "django:" + django + ":" + settings(django);
  const packages = folders(d).filter((n) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) && has(d + "/" + n, "__init__.py"));
  const asgi = /\b(fastapi|starlette|litestar|quart)\b/i.test(text(d + "/requirements.txt") + text(d + "/pyproject.toml"));
  for (const sub of [...new Set([".", "app", "src", "api", "server", "backend", ...packages])]) {
    const found = sources(d + "/" + sub).flatMap((file) => {
      const code = text(d + "/" + sub + "/" + file + ".py");
      // src/ is a package only when it says so or its files import each other as one.
      const top = sub === "." || (sub === "src" && !has(d + "/src", "__init__.py") && !/^\s*from [.]/m.test(code));
      const at = (top ? "" : sub + ".") + (file === "__init__" && !top ? "" : file);
      const say = (kind, name) => [{ file, code, name, how: [kind, ".", at.replace(/[.]$/, ""), name].join(":") }];
      if (/^\s*(import streamlit|from streamlit)\b/m.test(code)) return [{ file, code, name: "app", how: "streamlit:.:" + (sub === "." ? "" : sub + "/") + file + ".py" }];
      const made = /^([A-Za-z_]\w*)\s*(?::[^=\n]+)?=\s*(?:\w+[.])*(FastAPI|Starlette|Litestar|Quart|Flask)[(]/m.exec(code);
      if (made) return say(made[2] === "Flask" ? "wsgi" : "asgi", made[1]);
      const called = /^([A-Za-z_]\w*)\s*=\s*(create_app|make_app|get_app)[(]/m.exec(code);
      if (called) return say(asgi ? "asgi" : "wsgi", called[1]);
      const dash = /^([A-Za-z_]\w*)\s*=\s*\w+[.]server\s*(#.*)?$/m.exec(code);
      if (dash) return say("wsgi", dash[1]);
      const factory = /^def (create_app|make_app|get_app)[(]/m.exec(code);
      return factory && /\b(FastAPI|Starlette|Quart|Flask)[(]/.test(code) ? say(/\bFlask[(]/.test(code) ? "wsgifactory" : "asgifactory", factory[1]) : [];
    });
    // Of several, the one no other of them imports is the whole app; then the one called app.
    const used = (f) => found.some((o) => o !== f && new RegExp("^\\s*(from|import)\\s[^#\\n]*\\b" + f.file + "\\b", "m").test(o.code));
    const best = (list) => list.find((f) => ["app", "application"].includes(f.name)) || list[0];
    if (found.length) return (best(found.filter((f) => !used(f))) || best(found)).how;
  }
  return null;
};
const script = (d) => { const f = isPython(d) && ["main.py", "app.py", "server.py", "run.py"].find((n) => has(d, n)); return f ? "script:.:" + f : null; };
const isMain = (d) => names(d).some((e) => e.isFile() && e.name.endsWith(".go") && !e.name.endsWith("_test.go") && ((code) => /^package main\b/m.test(code) && /^func main[(]/m.test(code) && !/^[/][/]go:build ignore/m.test(code))(text(d + "/" + e.name)));
const go = (d) => {
  if (!has(d, "go.mod")) return null;
  if (isMain(d)) return ".";
  const mains = [...folders(d + "/cmd").map((n) => "cmd/" + n), ...folders(d)].filter((n) => isMain(d + "/" + n));
  return mains.length === 1 ? mains[0] : ["server", "api", "web", "app"].flatMap((n) => ["cmd/" + n, n]).find((n) => mains.includes(n)) || null;
};
// "<kind> <folder> <how>" for a server that can start, or null.
const server = (d) => { const how = python(d); if (how) return "python " + d + " " + how; const main = go(d); return main ? "go " + d + " " + main : null; };`;
