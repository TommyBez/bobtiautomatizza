import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { evaluate } from "@mdx-js/mdx";
import type { MetadataRoute } from "next";
import * as runtime from "react/jsx-runtime";
import {
  type ContentEntry,
  type PillolaMeta,
  slugsIn,
  sortByDateDesc,
  toPillole,
  toVideos,
  type VideoMeta,
} from "./content-core.ts";
import { isoDateTimeFormat, parseIsoDateTime, toEpoch } from "./datetime.ts";
import { serializeJsonLd, videoObjectJsonLd } from "./json-ld.ts";
import { formatDate, site } from "./site.ts";
import { buildSitemap } from "./sitemap.ts";

type EstreeNode = { type: string; [key: string]: unknown };
type MdastNode = {
  type: string;
  children?: MdastNode[];
  data?: { estree?: { body: EstreeNode[] } };
};

/**
 * Plugin remark: sostituisce gli `import` degli MDX con segnaposto `const x = undefined`.
 * Agli MDX il sito permette di importare componenti, immagini e moduli con l'alias `@/`, che risolve il
 * bundler e che Node da solo non sa caricare. Ai metadati non servono: così il test regge ogni MDX che
 * il sito accetta. Conseguenza voluta: `metadata` deve essere un oggetto scritto nel file, non un valore
 * importato (altrimenti qui risulta `undefined` e il test fallisce indicando il campo).
 */
function stubImports() {
  const visit = (node: MdastNode) => {
    const body = node.type === "mdxjsEsm" ? node.data?.estree?.body : undefined;
    body?.forEach((statement, i) => {
      if (statement.type !== "ImportDeclaration") return;
      const specifiers = statement.specifiers as { local: { name: string } }[];
      body[i] =
        specifiers.length === 0
          ? { type: "EmptyStatement" }
          : {
              type: "VariableDeclaration",
              kind: "const",
              declarations: specifiers.map(({ local }) => ({
                type: "VariableDeclarator",
                id: { type: "Identifier", name: local.name },
                init: { type: "Identifier", name: "undefined" },
              })),
            };
    });
    node.children?.forEach(visit);
  };
  return visit;
}

/** `export const metadata` di un MDX, compilato con @mdx-js/mdx: lo stesso compilatore che usa @next/mdx. */
async function readMdxMetadata(file: string): Promise<unknown> {
  const mod = await evaluate(await readFile(file, "utf8"), {
    ...runtime,
    baseUrl: pathToFileURL(file), // import.meta.url e URL relativi come nel file vero
    remarkPlugins: [stubImports],
  });
  return mod.metadata;
}

/** Legge `content/<folder>` come fa lib/content.ts: stessi slug (slugsIn), stesso compilatore MDX. */
async function loadEntries<Meta>(folder: "video" | "pillole") {
  const slugs = await slugsIn(folder);
  return Promise.all(
    slugs.map(
      async (slug): Promise<ContentEntry<Meta>> => ({
        slug,
        metadata: (await readMdxMetadata(
          path.join(process.cwd(), "content", folder, `${slug}.mdx`),
        )) as Meta,
      }),
    ),
  );
}

const videos = toVideos(await loadEntries<VideoMeta>("video"));
const pillole = toPillole(await loadEntries<PillolaMeta>("pillole"));
/** Quello che restituisce app/sitemap.ts e che Next scrive in sitemap.xml. */
const sitemap = buildSitemap(videos, pillole);

/**
 * Il serializzatore con cui Next scrive sitemap.xml. Non è un'API pubblica: Next è fissato a una versione
 * esatta in package.json, e se un aggiornamento sposta questo modulo il test dell'XML viene saltato con un
 * avviso (gli altri controlli sulla sitemap restano). Basta aggiornare il percorso qui.
 */
const NEXT_SITEMAP_MODULE =
  "next/dist/build/webpack/loaders/metadata/resolve-route-data.js";
const resolveSitemap = (() => {
  try {
    const mod = createRequire(import.meta.url)(NEXT_SITEMAP_MODULE) as {
      resolveSitemap?: (data: MetadataRoute.Sitemap) => string;
    };
    return typeof mod.resolveSitemap === "function"
      ? mod.resolveSitemap
      : undefined;
  } catch {
    return undefined;
  }
})();

/** JSON-LD come lo scrive la pagina /video/<slug>: videoObjectJsonLd → <JsonLd> (serializeJsonLd). */
const pageJsonLd = (video: (typeof videos)[number]) =>
  JSON.parse(serializeJsonLd(videoObjectJsonLd(video))) as {
    uploadDate: string;
  };

const lastModifiedOf = (pagePath: string) => {
  const url = new URL(pagePath, site.url).toString();
  const entry = sitemap.find((e) => e.url === url);
  assert.ok(entry, `${pagePath} manca nella sitemap`);
  return entry.lastModified;
};

const romeDay = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(
    new Date(iso),
  );

// Le due pagine segnalate da Search Console il 20/11/2026: prima avevano solo il giorno.
// L'orario è quello reale di pubblicazione su YouTube.
const reported = [
  ["claude-design", "2026-11-12T08:00:31Z", "2026-11-12", "12 novembre 2026"],
  [
    "cosa-e-una-skill",
    "2026-11-17T08:35:12Z",
    "2026-11-17",
    "17 novembre 2026",
  ],
] as const;

for (const [slug, uploadDate, day, shown] of reported) {
  test(`/video/${slug}: contenuto → JSON-LD → sitemap con data, ora e fuso`, () => {
    const video = videos.find((v) => v.slug === slug);
    assert.ok(video, `${slug} non caricato`);
    const jsonLd = pageJsonLd(video);
    assert.equal(jsonLd.uploadDate, uploadDate);
    assert.match(jsonLd.uploadDate, isoDateTimeFormat);
    assert.equal(romeDay(jsonLd.uploadDate), day);
    assert.equal(formatDate(video.date), shown); // la data mostrata in pagina resta quella
    assert.equal(lastModifiedOf(`/video/${slug}`), uploadDate);
  });
}

// Orari reali di pubblicazione su YouTube: non vanno arrotondati (la pillola del 16/11 era scritta 08:00:00Z).
const youtubeUploads = [
  ["/video/privacy-e-ai", "2026-12-17T08:00:11Z", "17 dicembre 2026"],
  ["/video/bot-marketplace", "2026-12-15T15:02:52Z", "15 dicembre 2026"],
  ["/video/mcp", "2026-12-10T08:00:36Z", "10 dicembre 2026"],
  ["/video/reception-elevenlabs", "2026-12-08T11:18:53Z", "8 dicembre 2026"],
  ["/video/piano-editoriale", "2026-12-03T08:00:30Z", "3 dicembre 2026"],
  ["/video/team-di-bot", "2026-12-01T08:00:21Z", "1 dicembre 2026"],
  ["/video/firecrawl", "2026-11-26T08:00:19Z", "26 novembre 2026"],
  ["/video/system-one-models", "2026-11-24T08:28:35Z", "24 novembre 2026"],
  ["/video/git-e-github", "2026-11-19T08:00:33Z", "19 novembre 2026"],
  [`${site.mondayPath}/2026-12-14`, "2026-12-14T09:30:10Z", "14 dicembre 2026"],
  [`${site.mondayPath}/2026-12-07`, "2026-12-07T07:03:01Z", "7 dicembre 2026"],
  [`${site.mondayPath}/2026-11-23`, "2026-11-23T08:00:03Z", "23 novembre 2026"],
  [`${site.mondayPath}/2026-11-16`, "2026-11-16T08:00:09Z", "16 novembre 2026"],
] as const;

for (const [pagePath, uploadDate, shown] of youtubeUploads) {
  test(`${pagePath}: data e ora di YouTube in pagina e in sitemap`, () => {
    const slug = pagePath.split("/").at(-1);
    const video = videos.find((v) => `/video/${v.slug}` === pagePath);
    const item = video ?? pillole.find((p) => p.slug === slug);
    assert.ok(item, `${pagePath} non caricato`);
    assert.equal(item.date, uploadDate);
    assert.equal(formatDate(item.date), shown);
    assert.equal(lastModifiedOf(pagePath), uploadDate);
    if (video) assert.equal(pageJsonLd(video).uploadDate, uploadDate);
  });
}

// Link ai reel Instagram delle puntate: il campo è opzionale e per ora c'è solo su queste.
const instagramReels = [
  ["/video/privacy-e-ai", "https://www.instagram.com/reel/DhCszuVNuK0/"],
  ["/video/bot-marketplace", "https://www.instagram.com/reel/Dg-USrtsAZB/"],
  ["/video/mcp", "https://www.instagram.com/reel/DgwtVm0PQPa/"],
  [
    "/video/reception-elevenlabs",
    "https://www.instagram.com/reel/Dgr4JeWuJgW/",
  ],
  ["/video/piano-editoriale", "https://www.instagram.com/reel/Dger2QdJNP5/"],
  [
    `${site.mondayPath}/2026-12-07`,
    "https://www.instagram.com/reel/Dgo0tCGhkJM/",
  ],
  [
    `${site.mondayPath}/2026-12-14`,
    "https://www.instagram.com/reel/Dg7Jvo_Bb0A/",
  ],
] as const;

for (const [pagePath, reel] of instagramReels) {
  test(`${pagePath}: link al reel Instagram`, () => {
    const item =
      videos.find((v) => `/video/${v.slug}` === pagePath) ??
      pillole.find((p) => `${site.mondayPath}/${p.slug}` === pagePath);
    assert.ok(item, `${pagePath} non caricato`);
    assert.equal(item.instagram, reel);
  });
}

// Puntata del 14/12: i testi approvati non dicono il periodo coperto.
test(`${site.mondayPath}/2026-12-14: senza periodo`, () => {
  const pillola = pillole.find((p) => p.slug === "2026-12-14");
  assert.ok(pillola, "2026-12-14 non caricata");
  assert.equal(pillola.period, undefined);
});

test("ogni video e ogni puntata del lunedì arriva a JSON-LD e sitemap con un datetime valido", () => {
  assert.ok(videos.length >= 5 && pillole.length >= 3);
  for (const video of videos) {
    const { uploadDate } = pageJsonLd(video);
    assert.doesNotThrow(() => parseIsoDateTime(uploadDate, video.slug));
    assert.ok(!Number.isNaN(toEpoch(video.date)), video.slug);
    assert.equal(lastModifiedOf(`/video/${video.slug}`), uploadDate);
  }
  for (const pillola of pillole) {
    assert.ok(!Number.isNaN(toEpoch(pillola.date)), pillola.slug);
    assert.equal(
      lastModifiedOf(`${site.mondayPath}/${pillola.slug}`),
      pillola.date,
    );
  }
});

test(
  "sitemap.xml come la scrive Next: <lastmod> uguale a uploadDate",
  {
    skip: resolveSitemap
      ? false
      : `${NEXT_SITEMAP_MODULE} non trovato: aggiornare il percorso`,
  },
  () => {
    const xml = resolveSitemap?.(sitemap) ?? "";
    const pages = [
      ...reported.map(([slug, uploadDate]) => [`/video/${slug}`, uploadDate]),
      ...youtubeUploads,
    ];
    for (const [pagePath, uploadDate] of pages) {
      const loc = `<loc>${new URL(pagePath, site.url)}</loc>`;
      assert.ok(
        xml.includes(`${loc}\n<lastmod>${uploadDate}</lastmod>`),
        pagePath,
      );
    }
  },
);

test("le liste sono dalla più recente, e le puntate attuali restano nello stesso ordine", () => {
  for (const list of [videos, pillole]) {
    for (let i = 1; i < list.length; i++) {
      assert.ok(
        toEpoch(list[i - 1].date) >= toEpoch(list[i].date),
        list[i].slug,
      );
    }
  }
  // Solo l'ordine relativo delle puntate di oggi: una puntata nuova, ovunque cada, non rompe il test.
  const today = [
    "privacy-e-ai",
    "bot-marketplace",
    "mcp",
    "reception-elevenlabs",
    "piano-editoriale",
    "team-di-bot",
    "firecrawl",
    "system-one-models",
    "git-e-github",
    "cosa-e-una-skill",
    "claude-design",
    "grok-bot",
    "report-meta-ads-claude",
    "progetti-claude",
  ];
  assert.deepEqual(
    videos.map((v) => v.slug).filter((s) => today.includes(s)),
    today,
  );
  const lunedi = [
    "2026-12-14",
    "2026-12-07",
    "2026-11-23",
    "2026-11-16",
    "2026-11-09",
    "2026-11-07",
  ];
  assert.deepEqual(
    pillole.map((p) => p.slug).filter((s) => lunedi.includes(s)),
    lunedi,
  );
});

test("l'ordine è per istante, non per stringa, e regge le parità", () => {
  // Alfabeticamente "…T09:00:31+01:00" viene dopo "…T08:30:00Z", ma è un istante precedente (08:00:31Z).
  const entries = [
    { slug: "prima", metadata: { date: "2026-11-12T09:00:31+01:00" } },
    { slug: "dopo", metadata: { date: "2026-11-12T08:30:00Z" } },
    // Stesso istante di "prima", scritto in UTC: a parità vale qualsiasi ordine tra i due.
    { slug: "stesso-istante", metadata: { date: "2026-11-12T08:00:31Z" } },
  ] as ContentEntry<VideoMeta>[];
  const sorted = toVideos(entries).map((v) => v.slug);
  assert.equal(sorted[0], "dopo");
  assert.deepEqual(sorted.slice(1).sort(), ["prima", "stesso-istante"]);

  // Riordinare una lista mescolata dà la stessa sequenza di istanti: si confrontano gli istanti e non
  // gli oggetti, perché a parità d'istante l'ordine tra i due video può cambiare senza essere un errore.
  const epochs = (list: typeof videos) => list.map((v) => toEpoch(v.date));
  const withTie = [...videos, { ...videos[0], slug: "copia-stesso-istante" }];
  assert.deepEqual(
    epochs(sortByDateDesc([...videos].reverse())),
    epochs(videos),
  );
  assert.deepEqual(
    epochs(sortByDateDesc([...withTie].reverse())),
    epochs(sortByDateDesc(withTie)),
  );
});

const fixtureDir = await mkdtemp(path.join(tmpdir(), "bob-mdx-"));
after(() => rm(fixtureDir, { recursive: true, force: true }));

test("il caricamento dei metadati regge gli MDX con import (relativi, alias @/, immagini)", async () => {
  await writeFile(path.join(fixtureDir, "helper.ts"), "export const x = 1;\n");
  const file = path.join(fixtureDir, "puntata.mdx");
  await writeFile(
    file,
    [
      'import { x } from "./helper.ts";',
      'import cover from "./covers/puntata.webp";',
      'import { Callout } from "@/components/callout";',
      'import "./stile.css";',
      "",
      "export const metadata = {",
      '  title: "T",',
      '  youtubeTitle: "T",',
      '  youtubeId: "abc",',
      '  format: "short",',
      '  date: "2026-11-20T10:00:00+01:00",',
      '  description: "d",',
      "  inBreve: [],",
      "  topics: [],",
      "  tools: [],",
      "};",
      "",
      "<Callout>Testo con {x} e <img src={cover.src} /></Callout>",
      "",
    ].join("\n"),
  );
  const metadata = (await readMdxMetadata(file)) as VideoMeta;
  const [video] = toVideos([{ slug: "puntata", metadata }]);
  assert.equal(video.date, "2026-11-20T10:00:00+01:00");
  assert.equal(pageJsonLd(video).uploadDate, "2026-11-20T10:00:00+01:00");
});
