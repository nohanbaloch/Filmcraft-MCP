import { FilmProject, IntExt, Scene } from "./types.js";
import { slugify } from "./store.js";

const SCENE_HEADING_RE = /^(?:(INT\.?\/EXT\.?|I\/E\.?|INT\.?|EXT\.?)\s+(.+)|\.([A-Z0-9].+))$/i;
const CHARACTER_CUE_RE = /^([A-Z][A-Z0-9 .'\-]{1,40})(?:\s*\([^)]+\))?$/;
const NON_CHARACTER_LINES = new Set([
  "CUT TO:",
  "FADE IN:",
  "FADE OUT.",
  "FADE TO BLACK.",
  "DISSOLVE TO:",
  "SMASH CUT TO:",
  "MATCH CUT TO:",
  "TITLE:",
  "THE END",
]);

function normalizeIntExt(prefix?: string): IntExt {
  if (!prefix) return "INT";
  const upper = prefix.toUpperCase().replace(/\./g, "");
  if (upper.includes("INT/EXT") || upper === "I/E") return "INT/EXT";
  if (upper.startsWith("EXT")) return "EXT";
  return "INT";
}

function parseSluglineParts(heading: string): {
  intExt: IntExt;
  locationName: string;
  timeOfDay: string;
  slugline: string;
} {
  const trimmed = heading.trim();
  const match = SCENE_HEADING_RE.exec(trimmed);

  if (!match) {
    return {
      intExt: "INT",
      locationName: trimmed,
      timeOfDay: "DAY",
      slugline: trimmed.toUpperCase(),
    };
  }

  const rawPrefix = match[1];
  const rest = (match[2] ?? match[3] ?? "").trim();
  const intExt = normalizeIntExt(rawPrefix);

  const dashIdx = rest.lastIndexOf(" - ");
  const locationName = dashIdx >= 0 ? rest.slice(0, dashIdx).trim() : rest;
  const timeOfDay = dashIdx >= 0 ? rest.slice(dashIdx + 3).trim().toUpperCase() : "DAY";

  return {
    intExt,
    locationName: locationName || "UNKNOWN LOCATION",
    timeOfDay: timeOfDay || "DAY",
    slugline: trimmed.replace(/^\./, "").toUpperCase(),
  };
}

function estimateEighths(lines: string[]): number {
  const nonEmpty = lines.filter((l) => l.trim().length > 0).length;
  return Math.max(1, Math.round((nonEmpty / 55) * 8));
}

function extractCharacters(lines: string[]): string[] {
  const found = new Set<string>();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || NON_CHARACTER_LINES.has(line)) continue;
    const prevBlank = i === 0 || lines[i - 1].trim() === "";
    const nextNonBlank = i + 1 < lines.length && lines[i + 1].trim() !== "";
    if (!prevBlank || !nextNonBlank) continue;

    const match = CHARACTER_CUE_RE.exec(line);
    if (match && match[1]) {
      const name = match[1].trim();
      if (name.length >= 2 && !SCENE_HEADING_RE.test(line)) {
        found.add(name);
      }
    }
  }
  return Array.from(found);
}

/**
 * Parses a Fountain-formatted screenplay string into structured Scene objects.
 */
export function parseFountainScript(scriptText: string, startingSceneNumber = 1): Scene[] {
  const normalized = scriptText.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  const blocks: { heading: string; bodyLines: string[] }[] = [];
  let current: { heading: string; bodyLines: string[] } | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (SCENE_HEADING_RE.test(trimmed)) {
      if (current) {
        blocks.push(current);
      }
      current = { heading: trimmed, bodyLines: [] };
    } else if (current) {
      current.bodyLines.push(line);
    }
  }

  if (current) {
    blocks.push(current);
  }

  return blocks.map((block, index) => {
    const sceneNumber = String(startingSceneNumber + index);
    const parts = parseSluglineParts(block.heading);
    const scriptContent = block.bodyLines.join("\n").trim();
    const characters = extractCharacters(block.bodyLines);
    const firstActionLine = block.bodyLines.find((l) => l.trim().length > 0)?.trim() ?? "";

    return {
      id: `scene-${sceneNumber}-${slugify(parts.locationName).slice(0, 24)}`,
      sceneNumber,
      slugline: parts.slugline,
      intExt: parts.intExt,
      locationName: parts.locationName,
      timeOfDay: parts.timeOfDay,
      summary: firstActionLine.slice(0, 140),
      scriptContent,
      pageCountEighths: estimateEighths(block.bodyLines),
      characters,
      props: [],
      wardrobe: [],
      vfxSfxNotes: [],
      status: "draft",
    };
  });
}

/**
 * Exports a FilmProject into a Fountain-formatted screenplay string.
 */
export function exportFountainScript(project: FilmProject): string {
  const header = [
    `Title: ${project.title}`,
    `Notes: Format: ${project.format} | Genre: ${project.genre} | Aspect Ratio: ${project.aspectRatio}`,
    project.logline ? `Summary: ${project.logline}` : "",
    "",
    "===",
    "",
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  const sceneBlocks = project.scenes.map((scene) => {
    const body = scene.scriptContent.trim();
    return body ? `${scene.slugline}\n\n${body}` : `${scene.slugline}\n\n${scene.summary}`;
  });

  return `${header}${sceneBlocks.join("\n\n")}\n`;
}
