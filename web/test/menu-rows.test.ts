// Written by GEL (flisk-sh/gel ADR 0097). These rows of the menu are the same on every Flisk site. Changed one on purpose? Change or
// remove its line here, and write `gel:menu-ok <reason>` in the file, or GEL puts it back.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "bun:test";

const LINES: [file: string, line: string][] = [
  ["../portal.config.tsx","{ label: 'Projects', to: '/', icon: FolderIcon, selectedIcon: FolderSolid, picture: 'stack' },"],
  ["../src/project-screens.ts","{ part: '', label: 'Deploy', icon: RocketLaunchIcon, selectedIcon: RocketSolid, picture: 'ship' },"]
];

test("the rows of the menu that every Flisk site shares are as everywhere", () => {
  const missing = LINES.filter(([file, line]) => !readFileSync(join(import.meta.dirname, file), "utf8").includes(line));
  expect(missing).toEqual([]);
});
