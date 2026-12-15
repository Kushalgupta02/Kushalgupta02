import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import subsetFont from "subset-font";

const require = createRequire(import.meta.url);
const FONT_DIR = path.join(path.dirname(require.resolve("@fontsource/jetbrains-mono/package.json")), "files");

let regularFontBuf = null;
let boldFontBuf = null;

async function loadFonts() {
  if (!regularFontBuf) {
    regularFontBuf = await fs.readFile(path.join(FONT_DIR, "jetbrains-mono-latin-400-normal.woff2"));
  }
  if (!boldFontBuf) {
    boldFontBuf = await fs.readFile(path.join(FONT_DIR, "jetbrains-mono-latin-700-normal.woff2"));
  }
}

/**
 * Produces inline @font-face CSS rules with JetBrains Mono (400 & 700) subsetted
 * strictly to the characters present in the given SVG card.
 */
export async function buildEmbeddedFontCss(regularText, boldText) {
  await loadFonts();
  const uniqueChars = (s) => [...new Set((s || "") + " ")].join("");

  const regChars = uniqueChars(regularText);
  const boldChars = uniqueChars(boldText);

  const [regSubset, boldSubset] = await Promise.all([
    subsetFont(regularFontBuf, regChars, { targetFormat: "woff2" }),
    subsetFont(boldFontBuf, boldChars, { targetFormat: "woff2" }),
  ]);

  return [
    `@font-face { font-family: 'JetBrains Mono'; font-style: normal; font-weight: 400; src: url('data:font/woff2;base64,${regSubset.toString("base64")}') format('woff2'); }`,
    `@font-face { font-family: 'JetBrains Mono'; font-style: normal; font-weight: 700; src: url('data:font/woff2;base64,${boldSubset.toString("base64")}') format('woff2'); }`,
  ].join("\n");
}
