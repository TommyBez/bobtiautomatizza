import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

// BPE-15: a 390px gli URL scritti come testo nei corpi MDX (le fonti di /video/mcp, i link in
// fondo a /video/privacy-e-ai) allargavano la colonna e la pagina scorreva in orizzontale.
// `wrap-anywhere` (overflow-wrap: anywhere) li manda a capo e riduce anche il min-content:
// con overflow-wrap: break-word la colonna grid, che ha min-width: auto, si allargherebbe lo stesso.
test("il wrapper dei corpi MDX manda a capo le stringhe lunghe senza spazi", async () => {
  const mdx = await readFile(
    path.join(process.cwd(), "mdx-components.tsx"),
    "utf8",
  );
  const wrapper = mdx.match(/\bwrapper:\s*\(props\)\s*=>\s*\(?\s*<div\b[^>]*>/);
  assert.ok(
    wrapper,
    "mdx-components.tsx deve definire un `wrapper` con un <div>",
  );
  assert.match(
    wrapper[0],
    /className="[^"]*\bwrap-anywhere\b[^"]*"/,
    "il wrapper MDX deve avere la classe `wrap-anywhere`",
  );
});
