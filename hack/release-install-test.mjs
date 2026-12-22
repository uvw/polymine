// Installs a release's files the way a player does, checks what they leave
// behind, plays a game in each copy, and uninstalls. The release workflow runs
// it on the final files, before anything is signed, attested, or published.
//
//   node hack/release-install-test.mjs DIR VERSION
//
// DIR holds the release files. On Windows it tests the installer and the
// portable ZIP, and on macOS both disk images and both updater archives. The
// real files install as the player's own Polymine, so it runs only on a
// GitHub-hosted runner.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const [dir, version] = process.argv.slice(2);
if (!dir || !/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error("usage: node hack/release-install-test.mjs DIR VERSION");
  process.exit(2);
}
if (process.env.GITHUB_ACTIONS !== "true" || process.env.RUNNER_ENVIRONMENT !== "github-hosted") {
  console.error("This installs and removes Polymine, so it runs only on a GitHub-hosted runner.");
  process.exit(2);
}

const hack = dirname(fileURLToPath(import.meta.url));
const smoke = join(hack, "cli-smoke.mjs");
const scratch = mkdtempSync(join(process.env.RUNNER_TEMP, "polymine-release-"));
const release = (name) => {
  const path = resolve(dir, `Polymine_${version}_${name}`);
  if (!existsSync(path)) throw new Error(`no ${path}`);
  return path;
};

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || !detail ? "" : `: ${detail}`}`);
  if (!ok) failures++;
}

function run(command, args, options = {}) {
  const done = spawnSync(command, args, { encoding: "utf8", ...options });
  const out = `${done.stdout ?? ""}`.trim();
  return {
    ok: done.status === 0,
    out,
    why: `${done.error ?? ""}${out}${done.stderr ?? ""}`.trim(),
  };
}

function must(command, args, options) {
  const done = run(command, args, options);
  if (!done.ok) throw new Error(`${command} ${args.join(" ")} failed: ${done.why}`);
  return done.out;
}

/** Checks the version of the copy in a folder, then plays a game in it. */
function testCopy(what, folder, cli) {
  const printed = run(cli, ["--version"]);
  check(
    `${what}: polymine-cli is ${version}`,
    printed.out === `polymine-cli ${version}`,
    printed.why,
  );
  const played = spawnSync(process.execPath, [smoke, "--bin", folder], { stdio: "inherit" });
  check(`${what}: the app starts and plays`, played.status === 0);
}

/** Whether a Windows program carries every image of Polymine's icon. */
function hasIcon(program) {
  const ico = readFileSync(join(hack, "../src-tauri/icons/icon.ico"));
  const bytes = readFileSync(program);
  // After a 6-byte header come 16-byte entries, each ending with its image's
  // size and offset. Programs hold the images unchanged.
  return Array.from({ length: ico.readUInt16LE(4) }, (_, i) => 6 + 16 * i).every((entry) => {
    const offset = ico.readUInt32LE(entry + 12);
    return bytes.includes(ico.subarray(offset, offset + ico.readUInt32LE(entry + 8)));
  });
}

function testWindows() {
  const setup = release("x64-setup.exe");
  const zip = release("x64_portable.zip");
  const folder = join(process.env.LOCALAPPDATA, "Polymine");
  const uninstallKey = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Polymine";
  const onPath = () =>
    run("reg", ["query", "HKCU\\Environment", "/v", "Path"])
      .out.split(/[;\r\n]|REG_(?:EXPAND_)?SZ/)
      .some((entry) => entry.trim().replace(/\\$/, "").toLowerCase() === folder.toLowerCase());
  if (existsSync(folder)) throw new Error(`Polymine is already in ${folder}`);

  console.log("Installer");
  check("installer: it has Polymine's icon", hasIcon(setup));
  const installed = run(setup, ["/S"]);
  check("installer: installs silently", installed.ok, installed.why);
  for (const file of ["polymine.exe", "polymine-cli.exe", "uninstall.exe"]) {
    const there = existsSync(join(folder, file));
    check(`installer: ${file} is there`, there);
    if (there && file !== "polymine-cli.exe") {
      check(`installer: ${file} has Polymine's icon`, hasIcon(join(folder, file)));
    }
  }
  const listed = run("reg", ["query", uninstallKey, "/v", "DisplayVersion"]);
  check(
    `installer: Installed apps lists ${version}`,
    listed.out.endsWith(` ${version}`),
    listed.why,
  );
  check("installer: polymine-cli is on the user's PATH", onPath());
  testCopy("installer", folder, join(folder, "polymine-cli.exe"));

  // _?= runs the uninstaller in place, so this waits for it to finish. Windows
  // needs that argument last and unquoted.
  const removed = run(join(folder, "uninstall.exe"), ["/S", `_?=${folder}`], {
    windowsVerbatimArguments: true,
  });
  check("installer: uninstalls silently", removed.ok, removed.why);
  for (const file of ["polymine.exe", "polymine-cli.exe"]) {
    check(`installer: ${file} is gone`, !existsSync(join(folder, file)));
  }
  check("installer: Installed apps no longer lists it", !run("reg", ["query", uninstallKey]).ok);
  check("installer: the user's PATH is clean", !onPath());

  console.log("\nPortable ZIP");
  // Windows' own tar reads ZIP files. Git's, which may come first on PATH, doesn't.
  must(join(process.env.SystemRoot, "System32", "tar.exe"), ["-xf", zip, "-C", scratch]);
  const portable = join(scratch, "Polymine");
  const files = readdirSync(portable).sort().join(", ");
  check(
    "portable: it holds the app, the CLI, and the marker",
    files === "Polymine.exe, polymine-cli.exe, portable",
    files,
  );
  const paths = run(join(portable, "polymine-cli.exe"), ["--compact", "paths"]);
  check(
    "portable: its data goes beside it",
    paths.ok &&
      JSON.parse(paths.out).dataDir.toLowerCase() === join(portable, "data").toLowerCase(),
    paths.why,
  );
  testCopy("portable", portable, join(portable, "polymine-cli.exe"));
}

function testMac(name, arch) {
  console.log(`\nmacOS, ${name}`);
  const mount = join(scratch, `${name}-image`);
  const applications = join(scratch, `${name}-applications`);
  const unpacked = join(scratch, `${name}-update`);
  for (const folder of [mount, applications, unpacked]) mkdirSync(folder);
  const app = join(applications, "Polymine.app");
  must("hdiutil", [
    "attach",
    release(`${name}.dmg`),
    "-nobrowse",
    "-readonly",
    "-mountpoint",
    mount,
  ]);
  try {
    must("ditto", [join(mount, "Polymine.app"), app]);
  } finally {
    must("hdiutil", ["detach", mount, "-force"]);
  }

  // The builds are ad-hoc signed. Without a valid signature, macOS calls a
  // downloaded app damaged instead of offering to open it.
  const signed = run("codesign", ["--verify", "--deep", "--strict", app]);
  check(`${name}: the app's signature is valid`, signed.ok, signed.why);
  const plist = join(app, "Contents/Info.plist");
  const listed = run("plutil", ["-extract", "CFBundleShortVersionString", "raw", plist]);
  check(`${name}: Finder shows ${version}`, listed.out === version, listed.why);
  const bin = join(app, "Contents/MacOS");
  for (const program of ["polymine", "polymine-cli"]) {
    const archs = run("lipo", ["-archs", join(bin, program)]);
    check(`${name}: ${program} is built for ${arch}`, archs.out === arch, archs.why);
  }
  testCopy(name, bin, join(bin, "polymine-cli"));

  must("tar", ["-xzf", release(`${name}.app.tar.gz`), "-C", unpacked]);
  const same = run("diff", ["-r", app, join(unpacked, "Polymine.app")]);
  check(`${name}: the updater's archive holds the same app`, same.ok, same.why);
}

try {
  if (process.platform === "win32") {
    testWindows();
  } else if (process.platform === "darwin") {
    testMac("aarch64", "arm64");
    testMac("x64", "x86_64");
  } else {
    throw new Error(`Polymine has no release for ${process.platform}`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

console.log(failures === 0 ? "\nAll install checks passed" : `\n${failures} checks failed`);
process.exit(failures === 0 ? 0 : 1);
