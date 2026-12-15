import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

// Regola di Tommy del 24/11/2026: «la riga che dice ambassador non la voglio. mai.», su tutto il sito.
const forbidden = /ambassador/i;
const roots = ["content", "app", "components", "lib", "emails"];
const textFile = /\.(mdx?|tsx?|jsx?|json|txt|html|svg)$/;

async function filesIn(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return filesIn(full);
      return Promise.resolve(textFile.test(entry.name) ? [full] : []);
    }),
  );
  return nested.flat();
}

test("nessuna riga o etichetta con «ambassador» nei contenuti e nel codice del sito", async () => {
  const files = (
    await Promise.all(
      roots.map((root) => filesIn(path.join(process.cwd(), root))),
    )
  ).flat();
  assert.ok(files.length > 10, "nessun file trovato: controllare i percorsi");
  const hits: string[] = [];
  for (const file of files) {
    if (path.basename(file) === "no-ambassador.test.ts") continue;
    const lines = (await readFile(file, "utf8")).split("\n");
    lines.forEach((line, i) => {
      if (forbidden.test(line))
        hits.push(`${path.relative(process.cwd(), file)}:${i + 1}`);
    });
  }
  assert.deepEqual(
    hits,
    [],
    `«ambassador» non deve comparire sul sito: ${hits.join(", ")}`,
  );
});
