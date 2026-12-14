import fs from "node:fs/promises";
import path from "node:path";
import { FilmProject, ProjectSummaryMeta } from "./types.js";

const ID_SANITIZE_RE = /[^a-zA-Z0-9_-]/g;

/**
 * Generates a URL-safe slug ID from a human-readable name.
 */
export function slugify(input: string): string {
  const base = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || `item-${Date.now()}`;
}

/**
 * Resolves the root directory where Filmcraft project JSON files are stored.
 */
export function getDataDir(overrideDir?: string): string {
  if (overrideDir && overrideDir.trim()) {
    return path.resolve(overrideDir);
  }
  if (process.env.FILMCRAFT_DATA_DIR && process.env.FILMCRAFT_DATA_DIR.trim()) {
    return path.resolve(process.env.FILMCRAFT_DATA_DIR);
  }
  return path.resolve(process.cwd(), ".filmcraft");
}

function projectFilePath(projectId: string, dataDir?: string): string {
  const safeId = projectId.replace(ID_SANITIZE_RE, "");
  if (!safeId) {
    throw new Error(`Invalid project ID: "${projectId}"`);
  }
  return path.join(getDataDir(dataDir), `${safeId}.json`);
}

export async function ensureDataDir(dataDir?: string): Promise<string> {
  const dir = getDataDir(dataDir);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export async function saveProject(project: FilmProject, dataDir?: string): Promise<FilmProject> {
  await ensureDataDir(dataDir);
  project.updatedAt = new Date().toISOString();
  const filePath = projectFilePath(project.id, dataDir);
  await fs.writeFile(filePath, JSON.stringify(project, null, 2), "utf8");
  return project;
}

export async function loadProject(projectId: string, dataDir?: string): Promise<FilmProject> {
  const filePath = projectFilePath(projectId, dataDir);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as FilmProject;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      throw new Error(`Project "${projectId}" not found in ${getDataDir(dataDir)}`);
    }
    throw err;
  }
}

export async function projectExists(projectId: string, dataDir?: string): Promise<boolean> {
  try {
    await fs.access(projectFilePath(projectId, dataDir));
    return true;
  } catch {
    return false;
  }
}

export async function listProjects(dataDir?: string): Promise<ProjectSummaryMeta[]> {
  const dir = await ensureDataDir(dataDir);
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results: ProjectSummaryMeta[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) {
      continue;
    }
    try {
      const raw = await fs.readFile(path.join(dir, entry.name), "utf8");
      const proj = JSON.parse(raw) as FilmProject;
      results.push({
        id: proj.id,
        title: proj.title,
        format: proj.format,
        genre: proj.genre,
        updatedAt: proj.updatedAt,
        sceneCount: proj.scenes.length,
        shotCount: proj.shots.length,
      });
    } catch {
      // Skip malformed JSON files instead of breaking project listing.
    }
  }

  return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Upserts an item by `id` inside a project collection array.
 */
export function upsertById<T extends { id: string }>(collection: T[], item: T): { item: T; created: boolean } {
  const idx = collection.findIndex((existing) => existing.id === item.id);
  if (idx >= 0) {
    collection[idx] = item;
    return { item, created: false };
  }
  collection.push(item);
  return { item, created: true };
}
