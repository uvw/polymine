// The npm packages whose code reaches the web UI's bundle. The third-party
// notices and a release's SBOM both list them.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Bundler runtime helpers have virtual ids; they come from these packages.
const VIRTUAL_PACKAGES = { "\0vite/": "vite", "\0rolldown/": "rolldown" };

/** The package directories behind every module that reaches the bundle. */
export async function bundledPackages() {
  const result = await build({
    configFile: join(root, "vite.config.ts"),
    root: join(root, "ui"),
    logLevel: "warn",
    build: { write: false, emptyOutDir: false },
  });
  const dirs = new Set();
  for (const { output: files } of [result].flat()) {
    for (const file of files) {
      if (file.type !== "chunk") continue;
      for (const id of file.moduleIds) {
        if (!file.modules[id]?.renderedLength) continue;
        const dir = packageDir(id);
        if (dir) dirs.add(dir);
      }
    }
  }
  return [...dirs];
}

function packageDir(id) {
  if (id.startsWith("\0")) {
    const prefix = Object.keys(VIRTUAL_PACKAGES).find((p) => id.startsWith(p));
    if (!prefix) throw new Error(`No package known for the virtual module ${JSON.stringify(id)}.`);
    return join(root, "node_modules", VIRTUAL_PACKAGES[prefix]);
  }
  const path = id.split("?")[0].replaceAll("\\", "/");
  const at = path.lastIndexOf("/node_modules/");
  if (at < 0) return null;
  const rest = path.slice(at + "/node_modules/".length).split("/");
  const name = rest[0].startsWith("@") ? rest.slice(0, 2).join("/") : rest[0];
  return `${path.slice(0, at)}/node_modules/${name}`;
}
