// Builds CAMP Lite: lite/camp-lite.src.html with SheetJS inlined, so the
// output is one self-contained HTML file that works offline (e.g. from
// SharePoint / OneDrive, or opened straight from a local folder).
// Run: npm run build:lite  ->  lite/dist/CAMP-Lite.html
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "camp-lite.src.html"), "utf8");
const sheetjs = readFileSync(join(here, "..", "node_modules", "xlsx", "dist", "xlsx.core.min.js"), "utf8");

const marker = "<!-- SHEETJS -->";
if (!src.includes(marker)) throw new Error(`Marker ${marker} not found in camp-lite.src.html`);
// "</script" inside the library would close the inline tag early.
const safe = sheetjs.replace(/<\/script/gi, "<\\/script");
const out = src.replace(marker, () => `<script>\n${safe}\n</script>`);

mkdirSync(join(here, "dist"), { recursive: true });
const target = join(here, "dist", "CAMP-Lite.html");
writeFileSync(target, out);
console.log(`Wrote ${target} (${(out.length / 1024).toFixed(0)} KB)`);
