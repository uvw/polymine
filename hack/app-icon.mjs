// Regenerates the app's icons in src-tauri/icons from ui/public/icon.svg, then
// puts ui/public/icon-small.svg into icon.ico's 16 and 24 pixel slots, where
// the full mine blurs into a blob. Also copies the icons into the website and
// draws the Microsoft Store package's logos in src-tauri/msix/Assets.
//
//   node hack/app-icon.mjs

import { Buffer } from "node:buffer";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";

const SMALL_SIZES = [16, 24];
const icons = "src-tauri/icons";

// Runs the Tauri CLI's script with node directly, so no shell parses the paths.
function tauriIcon(args) {
  const cli = join("node_modules", "@tauri-apps", "cli", "tauri.js");
  const run = spawnSync(process.execPath, [cli, "icon", ...args], { stdio: "inherit" });
  if (run.status !== 0) process.exit(run.status ?? 1);
}

tauriIcon(["ui/public/icon.svg"]);
// `tauri icon` also writes mobile icons, which this desktop app doesn't ship.
for (const folder of ["android", "ios"]) {
  rmSync(join(icons, folder), { recursive: true, force: true });
}

const small = mkdtempSync(join(tmpdir(), "polymine-icon-"));
tauriIcon(["ui/public/icon-small.svg", "-o", small, ...SMALL_SIZES.flatMap((n) => ["-p", `${n}`])]);

// An .ico is a 6-byte header, a 16-byte entry per image, then the images, each
// a PNG here. Width and height bytes are 0 for 256.
const ico = readFileSync(join(icons, "icon.ico"));
const count = ico.readUInt16LE(4);
const images = Array.from({ length: count }, (_, i) => {
  const entry = ico.subarray(6 + 16 * i, 22 + 16 * i);
  const size = entry[0] || 256;
  const data = SMALL_SIZES.includes(size)
    ? readFileSync(join(small, `${size}x${size}.png`))
    : ico.subarray(entry.readUInt32LE(12), entry.readUInt32LE(12) + entry.readUInt32LE(8));
  return { entry: Buffer.from(entry), data };
});
rmSync(small, { recursive: true, force: true });

let offset = 6 + 16 * count;
for (const image of images) {
  image.entry.writeUInt32LE(image.data.length, 8);
  image.entry.writeUInt32LE(offset, 12);
  offset += image.data.length;
}
writeFileSync(
  join(icons, "icon.ico"),
  Buffer.concat([ico.subarray(0, 6), ...images.map((i) => i.entry), ...images.map((i) => i.data)]),
);

// The website's icons: the SVG, a 32 pixel favicon, and Apple's 180 pixel touch icon.
const site = "site/public/assets";
copyFileSync("ui/public/icon.svg", join(site, "icon.svg"));
copyFileSync(join(icons, "32x32.png"), join(site, "favicon-32.png"));
const touch = mkdtempSync(join(tmpdir(), "polymine-icon-"));
tauriIcon(["ui/public/icon.svg", "-o", touch, "-p", "180"]);
copyFileSync(join(touch, "180x180.png"), join(site, "apple-touch-icon.png"));
rmSync(touch, { recursive: true, force: true });

// The Store package's logos. Windows picks one by the qualifiers in its name: a
// display scale, or a target size for the taskbar and Start. An unplated logo
// gets no backplate, in dark mode and in light mode.
const assets = "src-tauri/msix/Assets";
rmSync(assets, { recursive: true, force: true });
mkdirSync(assets, { recursive: true });
const logos = new Map();
for (const [name, size] of [
  ["StoreLogo", 50],
  ["Square150x150Logo", 150],
  ["Square44x44Logo", 44],
]) {
  for (const scale of [100, 125, 150, 200, 400]) {
    logos.set(`${name}.scale-${scale}`, Math.round((size * scale) / 100));
  }
}
for (const size of [16, 20, 24, 32, 40, 48, 64, 256]) {
  for (const form of ["", "_altform-unplated", "_altform-lightunplated"]) {
    logos.set(`Square44x44Logo.targetsize-${size}${form}`, size);
  }
}
const drawn = mkdtempSync(join(tmpdir(), "polymine-icon-"));
const isSmall = (size) => size <= Math.max(...SMALL_SIZES);
for (const [svg, wanted] of [
  ["ui/public/icon.svg", (size) => !isSmall(size)],
  ["ui/public/icon-small.svg", isSmall],
]) {
  const sizes = [...new Set(logos.values())].filter(wanted);
  tauriIcon([svg, "-o", drawn, ...sizes.flatMap((n) => ["-p", `${n}`])]);
}
for (const [name, size] of logos) {
  copyFileSync(join(drawn, `${size}x${size}.png`), join(assets, `${name}.png`));
}
rmSync(drawn, { recursive: true, force: true });

console.log(
  `Wrote ${icons}, with icon-small.svg at ${SMALL_SIZES.join(" and ")} pixels in icon.ico, the website's icons in ${site}, and the Store package's logos in ${assets}.`,
);
