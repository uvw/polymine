// Writes a release's software bill of materials (SBOM), as SPDX 2.3 JSON: each
// file players download, the app inside it, and the Rust crates and npm
// packages compiled into that app. A scan of the binaries finds no crates, and
// one of Cargo.lock lists the build and test crates too, so this asks cargo
// which crates each target links.
//
//   node hack/sbom.mjs make VERSION DIR OUT   describes the release files in DIR
//   node hack/sbom.mjs test                   checks the packages against the
//                                             third-party notices, and an SBOM
//                                             of stand-in files
//
// Needs cargo and the npm packages (npm ci).

import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { bundledPackages } from "./ui-packages.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const repo = "https://github.com/uvw/polymine";
const read = (path) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");

// Each target's release files, named after the version.
const TARGETS = {
  "aarch64-apple-darwin": (v) => [`Polymine_${v}_aarch64.dmg`, `Polymine_${v}_aarch64.app.tar.gz`],
  "x86_64-apple-darwin": (v) => [`Polymine_${v}_x64.dmg`, `Polymine_${v}_x64.app.tar.gz`],
  "x86_64-pc-windows-msvc": (v) => [
    `Polymine_${v}_x64-setup.exe`,
    `Polymine_${v}_x64_portable.zip`,
  ],
};

function fail(message) {
  console.error(`sbom: ${message}`);
  process.exit(1);
}

/**
 * The registry crates in the app and the CLI for a target, as a map from
 * "name version" to the license. Procedural macros run in the compiler, so they
 * and what only they use aren't linked in.
 */
function crates(target) {
  const found = new Map();
  for (const shipped of ["polymine", "polymine-cli"]) {
    const args = [
      "tree",
      "--locked",
      "-p",
      shipped,
      "--target",
      target,
      "-e",
      "normal,no-proc-macro",
    ];
    const tree = spawnSync("cargo", [...args, "--prefix", "none", "-f", "{p}|{l}"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "inherit"],
    });
    if (tree.status !== 0) fail(`cargo tree failed for ${shipped} on ${target}`);
    for (const line of tree.stdout.split(/\r?\n/)) {
      if (!line) continue;
      const [id, license] = line.replace(/ \(\*\)$/, "").split("|");
      const [name, version, ...source] = id.split(" ");
      if (/^polymine(-|$)/.test(name)) continue;
      // A path or a git URL follows the version of a crate from elsewhere.
      if (source.length > 0) fail(`${name} comes from ${source.join(" ")}, not a registry`);
      found.set(`${name} ${version.slice(1)}`, license);
    }
  }
  if (found.size === 0) fail(`cargo tree printed no crates for ${target}`);
  return found;
}

/** Cargo.lock's checksum for each crate: the SHA-256 of the .crate file. */
function crateChecksums() {
  const entry = /name = "([^"]+)"\nversion = "([^"]+)"\nsource = "[^"]+"\nchecksum = "([^"]+)"/g;
  return new Map(
    [...read("Cargo.lock").matchAll(entry)].map(([, name, version, sum]) => [
      `${name} ${version}`,
      sum,
    ]),
  );
}

const spdxId = (text) => `SPDXRef-${text.replace(/[^A-Za-z0-9.-]/g, "-")}`;

function entry({ id, name, version, license, location, purl, checksum, file }) {
  if (!license) fail(`${name} ${version} names no license`);
  return {
    SPDXID: spdxId(id),
    name,
    versionInfo: version,
    ...(file ? { packageFileName: file } : {}),
    supplier: "NOASSERTION",
    downloadLocation: location,
    filesAnalyzed: false,
    ...(checksum ? { checksums: [checksum] } : {}),
    licenseConcluded: "NOASSERTION",
    // Older crates write "MIT/Apache-2.0", which SPDX spells with OR.
    licenseDeclared: license.replaceAll(/\s*\/\s*/g, " OR "),
    copyrightText: "NOASSERTION",
    ...(purl
      ? {
          externalRefs: [
            {
              referenceCategory: "PACKAGE-MANAGER",
              referenceType: "purl",
              referenceLocator: purl,
            },
          ],
        }
      : {}),
  };
}

async function npmPackages() {
  const locked = JSON.parse(read("package-lock.json")).packages;
  return (await bundledPackages()).map((dir) => {
    const { name, version, license } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const path = dir.replaceAll("\\", "/");
    const { resolved, integrity } = locked[path.slice(path.indexOf("node_modules/"))] ?? {};
    if (!resolved || !integrity?.startsWith("sha512-")) {
      fail(`package-lock.json has no SHA-512 for ${name} ${version}`);
    }
    return entry({
      id: `npm-${name}-${version}`,
      name,
      version,
      license,
      location: resolved,
      purl: `pkg:npm/${name.replace(/^@/, "%40")}@${version}`,
      checksum: {
        algorithm: "SHA512",
        checksumValue: Buffer.from(integrity.slice("sha512-".length), "base64").toString("hex"),
      },
    });
  });
}

async function make(version, dir, out) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`'${version}' is not a MAJOR.MINOR.PATCH version`);
  const rust = /^channel = "(.+)"/m.exec(read("rust-toolchain.toml"))?.[1];
  if (!rust) fail("rust-toolchain.toml names no version");
  const sums = crateChecksums();
  const npm = await npmPackages();
  const std = entry({
    id: `rust-std-${rust}`,
    name: "rust-std",
    version: rust,
    license: "MIT OR Apache-2.0",
    location: `https://github.com/rust-lang/rust/tree/${rust}`,
    purl: `pkg:github/rust-lang/rust@${rust}`,
  });
  const packages = new Map([std, ...npm].map((pkg) => [pkg.SPDXID, pkg]));
  const relationships = [];
  const relate = (from, relationshipType, to) =>
    relationships.push({ spdxElementId: from, relationshipType, relatedSpdxElement: to });
  const contents = createHash("sha256");

  for (const [target, files] of Object.entries(TARGETS)) {
    const app = entry({
      id: `polymine-${target}`,
      name: "polymine",
      version,
      license: "MIT",
      location: `${repo}/releases/tag/v${version}`,
      purl: `pkg:github/uvw/polymine@v${version}`,
    });
    app.comment = `Polymine and polymine-cli for ${target}`;
    app.primaryPackagePurpose = "APPLICATION";
    packages.set(app.SPDXID, app);

    for (const file of files(version)) {
      const path = join(dir, file);
      if (!existsSync(path)) fail(`no ${file} in ${dir}`);
      const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
      contents.update(hash);
      const download = entry({
        id: file,
        name: file,
        version,
        license: "MIT",
        location: `${repo}/releases/download/v${version}/${file}`,
        checksum: { algorithm: "SHA256", checksumValue: hash },
        file,
      });
      packages.set(download.SPDXID, download);
      relate("SPDXRef-DOCUMENT", "DESCRIBES", download.SPDXID);
      relate(download.SPDXID, "CONTAINS", app.SPDXID);
    }

    relate(app.SPDXID, "DEPENDS_ON", std.SPDXID);
    for (const pkg of npm) relate(app.SPDXID, "DEPENDS_ON", pkg.SPDXID);
    for (const [crate, license] of crates(target)) {
      const [name, crateVersion] = crate.split(" ");
      const checksum = sums.get(crate);
      if (!checksum) fail(`Cargo.lock has no checksum for ${crate}`);
      const pkg = entry({
        id: `crate-${name}-${crateVersion}`,
        name,
        version: crateVersion,
        license,
        location: `https://static.crates.io/crates/${name}/${crateVersion}/download`,
        purl: `pkg:cargo/${name}@${encodeURIComponent(crateVersion)}`,
        checksum: { algorithm: "SHA256", checksumValue: checksum },
      });
      packages.set(pkg.SPDXID, pkg);
      relate(app.SPDXID, "DEPENDS_ON", pkg.SPDXID);
    }
  }

  const document = {
    spdxVersion: "SPDX-2.3",
    dataLicense: "CC0-1.0",
    SPDXID: "SPDXRef-DOCUMENT",
    name: `Polymine ${version}`,
    documentNamespace: `${repo}/spdx/${version}/${contents.digest("hex")}`,
    creationInfo: {
      created: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
      creators: ["Tool: polymine-hack-sbom.mjs"],
    },
    comment:
      "The files players download, the app in each, and what is compiled into it. " +
      "The installer's own code, from NSIS, is not listed.",
    packages: [...packages.values()],
    relationships,
  };
  writeFileSync(out, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`${out} lists ${document.packages.length} packages`);
  return document;
}

async function selftest() {
  const check = (name, ok, detail = "") => {
    if (!ok) fail(`test: ${name}${detail ? `:\n${detail}` : ""}`);
    console.log(`ok   ${name}`);
  };
  const missing = (ours, theirs) => [...ours].filter((x) => !theirs.has(x)).join("\n");

  // The notices also list what procedural macros use, which only the compiler
  // runs, so they may name more crates than the SBOM but never fewer.
  const notices = read("ui/src/lib/notices/THIRD-PARTY-NOTICES.txt");
  const linked = new Set(Object.keys(TARGETS).flatMap((target) => [...crates(target).keys()]));
  const noticed = new Set(
    [...notices.matchAll(/^- (\S+) (\S+): https:\/\/crates\.io\/crates\//gm)].map(
      ([, name, version]) => `${name} ${version}`,
    ),
  );
  const unnoticed = missing(linked, noticed);
  check("the notices list every linked crate", unnoticed === "", unnoticed);

  const dir = mkdtempSync(join(tmpdir(), "polymine-sbom-"));
  try {
    const files = Object.values(TARGETS).flatMap((names) => names("1.2.3"));
    for (const file of files) writeFileSync(join(dir, file), `stand-in ${file}`);
    const sbom = await make("1.2.3", dir, join(dir, "sbom.json"));
    const web = notices.slice(
      notices.indexOf("Web UI: npm packages"),
      notices.indexOf("App and command line: Rust crates"),
    );
    const npm = new Set(
      sbom.packages
        .filter((pkg) => pkg.SPDXID.startsWith("SPDXRef-npm-"))
        .map((pkg) => `${pkg.name} ${pkg.versionInfo}`),
    );
    const npmNoticed = new Set(
      [...web.matchAll(/^-{80}\n(\S+) (\S+) \(/gm)].map(
        ([, name, version]) => `${name} ${version}`,
      ),
    );
    const npmDiff = missing(npm, npmNoticed) + missing(npmNoticed, npm);
    check("the npm packages are the ones the notices list", npmDiff === "", npmDiff);

    const ids = sbom.packages.map((pkg) => pkg.SPDXID);
    check("every package has its own id", new Set(ids).size === ids.length);
    const known = new Set(["SPDXRef-DOCUMENT", ...ids]);
    check(
      "every relationship names listed packages",
      sbom.relationships.every(
        (r) => known.has(r.spdxElementId) && known.has(r.relatedSpdxElement),
      ),
    );
    check(
      "it describes each release file by its hash",
      files.every((file) => {
        const hash = createHash("sha256").update(`stand-in ${file}`).digest("hex");
        return sbom.packages.some(
          (pkg) => pkg.packageFileName === file && pkg.checksums[0].checksumValue === hash,
        );
      }),
    );
    const uses = (target, name) =>
      sbom.relationships.some(
        (r) =>
          r.spdxElementId === spdxId(`polymine-${target}`) &&
          r.relatedSpdxElement.startsWith(spdxId(`crate-${name}-`)),
      );
    check(
      "each target lists its own crates",
      uses("x86_64-pc-windows-msvc", "webview2-com") &&
        !uses("aarch64-apple-darwin", "webview2-com") &&
        uses("aarch64-apple-darwin", "objc2-app-kit") &&
        !uses("x86_64-pc-windows-msvc", "objc2-app-kit"),
    );
    // A test crate, a build crate, and a procedural macro.
    const names = new Set(sbom.packages.map((pkg) => pkg.name));
    const extra = ["proptest", "tauri-build", "serde_derive"].filter((name) => names.has(name));
    check("it leaves out what isn't linked in", extra.length === 0, extra.join(", "));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log("All SBOM tests passed");
}

const [mode, ...args] = process.argv.slice(2);
if (mode === "make" && args.length === 3) await make(...args);
else if (mode === "test" && args.length === 0) await selftest();
else fail("usage: node hack/sbom.mjs make VERSION DIR OUT | test");
