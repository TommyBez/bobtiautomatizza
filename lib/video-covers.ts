import type { StaticImageData } from "next/image";
import lunedi20261207 from "@/content/pillole/covers/2026-12-07.webp";
import lunedi20261214 from "@/content/pillole/covers/2026-12-14.webp";
import lunedi20261221 from "@/content/pillole/covers/2026-12-21.webp";
import lunedi20261228 from "@/content/pillole/covers/2026-12-28.webp";
import botMarketplace from "@/content/video/covers/bot-marketplace.webp";
import claudeInstallAsApp from "@/content/video/covers/claude-install-as-app.webp";
import cosaEUnaSkill from "@/content/video/covers/cosa-e-una-skill.webp";
import firecrawl from "@/content/video/covers/firecrawl.webp";
import gitEGithub from "@/content/video/covers/git-e-github.webp";
import mcp from "@/content/video/covers/mcp.webp";
import modelloAgenteHarness from "@/content/video/covers/modello-agente-harness.webp";
import pianoEditoriale from "@/content/video/covers/piano-editoriale.webp";
import privacyEAi from "@/content/video/covers/privacy-e-ai.webp";
import promptInjection from "@/content/video/covers/prompt-injection.webp";
import receptionElevenlabs from "@/content/video/covers/reception-elevenlabs.webp";
import systemOneModels from "@/content/video/covers/system-one-models.webp";
import teamDiBot from "@/content/video/covers/team-di-bot.webp";

/**
 * Copertine ufficiali dei video, per slug. Prendono il posto della miniatura di YouTube;
 * i video senza copertina qui continuano a usare quella.
 */
const videoCovers: Record<string, StaticImageData> = {
  "bot-marketplace": botMarketplace,
  "claude-install-as-app": claudeInstallAsApp,
  "cosa-e-una-skill": cosaEUnaSkill,
  firecrawl,
  "git-e-github": gitEGithub,
  mcp,
  "modello-agente-harness": modelloAgenteHarness,
  "piano-editoriale": pianoEditoriale,
  "privacy-e-ai": privacyEAi,
  "prompt-injection": promptInjection,
  "reception-elevenlabs": receptionElevenlabs,
  "system-one-models": systemOneModels,
  "team-di-bot": teamDiBot,
};

export function getVideoCover(slug: string): StaticImageData | undefined {
  return Object.hasOwn(videoCovers, slug) ? videoCovers[slug] : undefined;
}

/** Come `videoCovers`, per le puntate del lunedì (slug = data). Senza copertina resta la miniatura di YouTube. */
const pillolaCovers: Record<string, StaticImageData> = {
  "2026-12-07": lunedi20261207,
  "2026-12-14": lunedi20261214,
  "2026-12-21": lunedi20261221,
  "2026-12-28": lunedi20261228,
};

export function getPillolaCover(slug: string): StaticImageData | undefined {
  return Object.hasOwn(pillolaCovers, slug) ? pillolaCovers[slug] : undefined;
}
