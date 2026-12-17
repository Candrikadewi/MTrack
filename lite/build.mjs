// Builds CAMP Lite: the real CAMP pages (app/, components/, lib/) bundled
// into ONE self-contained HTML file, with Supabase swapped for a local
// database that saves to a shared OneDrive/SharePoint folder (lite/app).
// Run: npm run build:lite  ->  lite/dist/CAMP-Lite.html
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const app = join(here, "app");

// --- JavaScript --------------------------------------------------------------

const swaps = [
  // Supabase (also reached by relative paths inside lib/) -> local database
  { filter: /(^|\/)supabase\/client$/, path: join(app, "localdb.ts") },
  { filter: /^next\/link$/, path: join(app, "shims/next-link.tsx") },
  { filter: /^next\/navigation$/, path: join(app, "shims/next-navigation.ts") },
  { filter: /^@\/app\/login\/actions$/, path: join(app, "shims/login-actions.ts") },
  { filter: /^server-only$/, path: join(app, "shims/empty.ts") },
];

const swapPlugin = {
  name: "camp-lite-swaps",
  setup(b) {
    for (const s of swaps) b.onResolve({ filter: s.filter }, () => ({ path: s.path }));
  },
};

const js = await build({
  entryPoints: [join(app, "main.tsx")],
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: ["chrome100", "edge100"],
  minify: true,
  legalComments: "none",
  jsx: "automatic",
  tsconfig: join(root, "tsconfig.json"),
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_SUPABASE_URL": '""',
    "process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY": '""',
  },
  plugins: [swapPlugin],
  logLevel: "warning",
});
const script = js.outputFiles[0].text;

// --- CSS: CAMP's own globals.css + Tailwind over the bundled sources -------

const globals = readFileSync(join(root, "app", "globals.css"), "utf8");
const cssIn = globals.replace(
  '@import "tailwindcss";',
  [
    '@import "tailwindcss" source(none);',
    '@source "../../app";',
    '@source "../../components";',
    '@source "../../lib";',
    '@source "../app";',
  ].join("\n")
);
const css = (
  await postcss([tailwind({ base: root, optimize: { minify: true } })]).process(cssIn, { from: join(here, "dist", "camp.css") })
).css;

// --- HTML -------------------------------------------------------------------

const html = `<!DOCTYPE html>
<html lang="id" class="h-full antialiased">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>CAMP Lite - Centralized Access for Manpower Planning</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono&display=swap" rel="stylesheet" />
<style>:root{--font-geist-sans:"Geist",ui-sans-serif,system-ui,"Segoe UI",Roboto,sans-serif;--font-geist-mono:"Geist Mono",ui-monospace,Consolas,monospace}</style>
<style>${css}</style>
</head>
<body class="min-h-full bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
<div id="root"></div>
<script>${script.replace(/<\/script/gi, "<\\/script")}</script>
</body>
</html>
`;

mkdirSync(join(here, "dist"), { recursive: true });
const target = join(here, "dist", "CAMP-Lite.html");
writeFileSync(target, html);
console.log(
  `Wrote ${target} (${(html.length / 1024).toFixed(0)} KB: JS ${(script.length / 1024).toFixed(0)} KB, CSS ${(css.length / 1024).toFixed(0)} KB)`
);
