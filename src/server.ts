import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { exportFountainScript, parseFountainScript } from "./fountain.js";
import {
  buildStoryboardPrompts,
  formatCallSheetMarkdown,
  formatPageEighths,
  formatStripboardMarkdown,
} from "./formatters.js";
import {
  listProjects,
  loadProject,
  projectExists,
  saveProject,
  slugify,
  upsertById,
} from "./store.js";
import {
  CallSheet,
  Character,
  FilmProject,
  Location,
  Scene,
  Shot,
} from "./types.js";

function jsonResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function textResult(text: string) {
  return {
    content: [{ type: "text" as const, text }],
  };
}

const dataDirSchema = z
  .string()
  .optional()
  .describe("Optional directory for storing Filmcraft project JSON files (defaults to FILMCRAFT_DATA_DIR or ./.filmcraft)");

export function createFilmcraftServer(): McpServer {
  const server = new McpServer({
    name: "filmcraft-mcp",
    version: "1.0.0",
  });

  // ---------------------------------------------------------------------------
  // Project Management Tools
  // ---------------------------------------------------------------------------

  server.registerTool(
    "create_project",
    {
      title: "Create Film Project",
      description: "Create a new Filmcraft screenwriting and pre-production project.",
      inputSchema: {
        title: z.string().min(1).describe("Project title"),
        logline: z.string().default("").describe("One- or two-sentence logline"),
        genre: z.string().default("Drama").describe("Primary genre"),
        format: z
          .enum(["feature", "short", "series_episode", "commercial", "documentary"])
          .default("short")
          .describe("Production format"),
        aspectRatio: z.string().default("16:9").describe("Target aspect ratio (e.g. 2.39:1, 16:9, 1.85:1)"),
        targetRuntimeMinutes: z.number().positive().optional().describe("Target runtime in minutes"),
        projectId: z.string().optional().describe("Optional custom slug ID"),
        dataDir: dataDirSchema,
      },
    },
    async ({ title, logline, genre, format, aspectRatio, targetRuntimeMinutes, projectId, dataDir }) => {
      const id = projectId ? slugify(projectId) : slugify(title);
      if (await projectExists(id, dataDir)) {
        throw new Error(`Project "${id}" already exists. Choose a different projectId or title.`);
      }
      const now = new Date().toISOString();
      const project: FilmProject = {
        id,
        title,
        logline,
        genre,
        format,
        aspectRatio,
        targetRuntimeMinutes,
        createdAt: now,
        updatedAt: now,
        characters: [],
        locations: [],
        scenes: [],
        shots: [],
        callSheets: [],
      };
      await saveProject(project, dataDir);
      return jsonResult({ created: true, project });
    },
  );

  server.registerTool(
    "list_projects",
    {
      title: "List Film Projects",
      description: "List all Filmcraft projects in the workspace data directory.",
      inputSchema: {
        dataDir: dataDirSchema,
      },
    },
    async ({ dataDir }) => {
      const projects = await listProjects(dataDir);
      return jsonResult({ count: projects.length, projects });
    },
  );

  server.registerTool(
    "get_project_summary",
    {
      title: "Get Project Summary",
      description: "Get production statistics, characters, locations, scenes, and call sheets for a project.",
      inputSchema: {
        projectId: z.string().min(1),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      const totalEighths = project.scenes.reduce((sum, s) => sum + s.pageCountEighths, 0);
      const totalShotSeconds = project.shots.reduce((sum, s) => sum + s.durationSeconds, 0);
      return jsonResult({
        id: project.id,
        title: project.title,
        logline: project.logline,
        genre: project.genre,
        format: project.format,
        aspectRatio: project.aspectRatio,
        targetRuntimeMinutes: project.targetRuntimeMinutes,
        stats: {
          characters: project.characters.length,
          locations: project.locations.length,
          scenes: project.scenes.length,
          totalPages: formatPageEighths(totalEighths),
          totalEighths,
          shots: project.shots.length,
          estimatedShotRuntimeSeconds: totalShotSeconds,
          callSheets: project.callSheets.length,
        },
        characters: project.characters,
        locations: project.locations,
        scenes: project.scenes.map((s) => ({
          id: s.id,
          sceneNumber: s.sceneNumber,
          slugline: s.slugline,
          pageCountEighths: s.pageCountEighths,
          status: s.status,
          characters: s.characters,
        })),
        callSheets: project.callSheets.map((c) => ({
          id: c.id,
          dayNumber: c.dayNumber,
          shootDate: c.shootDate,
          title: c.title,
          sceneCount: c.sceneIds.length,
        })),
      });
    },
  );

  // ---------------------------------------------------------------------------
  // Screenwriting & Breakdown Tools
  // ---------------------------------------------------------------------------

  server.registerTool(
    "upsert_character",
    {
      title: "Upsert Character",
      description: "Add or update a character in a Filmcraft project.",
      inputSchema: {
        projectId: z.string().min(1),
        id: z.string().optional().describe("Character ID (defaults to slugified name)"),
        name: z.string().min(1),
        role: z.enum(["lead", "supporting", "minor", "extra"]).default("supporting"),
        description: z.string().default(""),
        arc: z.string().optional(),
        castActor: z.string().optional(),
        wardrobeNotes: z.string().optional(),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, id, name, role, description, arc, castActor, wardrobeNotes, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      const character: Character = {
        id: id ? slugify(id) : slugify(name),
        name,
        role,
        description,
        arc,
        castActor,
        wardrobeNotes,
      };
      const result = upsertById(project.characters, character);
      await saveProject(project, dataDir);
      return jsonResult(result);
    },
  );

  server.registerTool(
    "upsert_location",
    {
      title: "Upsert Location",
      description: "Add or update a filming location in a Filmcraft project.",
      inputSchema: {
        projectId: z.string().min(1),
        id: z.string().optional(),
        name: z.string().min(1),
        intExt: z.enum(["INT", "EXT", "INT/EXT"]).default("INT"),
        timeOfDayDefault: z.string().default("DAY"),
        address: z.string().optional(),
        notes: z.string().optional(),
        permitsRequired: z.boolean().optional(),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, id, name, intExt, timeOfDayDefault, address, notes, permitsRequired, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      const location: Location = {
        id: id ? slugify(id) : slugify(name),
        name,
        intExt,
        timeOfDayDefault,
        address,
        notes,
        permitsRequired,
      };
      const result = upsertById(project.locations, location);
      await saveProject(project, dataDir);
      return jsonResult(result);
    },
  );

  server.registerTool(
    "upsert_scene",
    {
      title: "Upsert Scene",
      description: "Add or update a scene with slugline, Fountain script content, breakdown elements, and 1/8th page count.",
      inputSchema: {
        projectId: z.string().min(1),
        id: z.string().optional(),
        sceneNumber: z.string().min(1),
        slugline: z.string().min(1).describe("e.g. INT. DINER - NIGHT"),
        intExt: z.enum(["INT", "EXT", "INT/EXT"]).default("INT"),
        locationId: z.string().optional(),
        locationName: z.string().min(1),
        timeOfDay: z.string().default("DAY"),
        summary: z.string().default(""),
        scriptContent: z.string().default(""),
        pageCountEighths: z.number().int().min(1).default(1),
        characters: z.array(z.string()).default([]),
        props: z.array(z.string()).default([]),
        wardrobe: z.array(z.string()).default([]),
        vfxSfxNotes: z.array(z.string()).default([]),
        status: z.enum(["draft", "locked", "shot"]).default("draft"),
        dataDir: dataDirSchema,
      },
    },
    async ({
      projectId,
      id,
      sceneNumber,
      slugline,
      intExt,
      locationId,
      locationName,
      timeOfDay,
      summary,
      scriptContent,
      pageCountEighths,
      characters,
      props,
      wardrobe,
      vfxSfxNotes,
      status,
      dataDir,
    }) => {
      const project = await loadProject(projectId, dataDir);
      const scene: Scene = {
        id: id ? slugify(id) : `scene-${slugify(sceneNumber)}-${slugify(locationName).slice(0, 24)}`,
        sceneNumber,
        slugline: slugline.toUpperCase(),
        intExt,
        locationId,
        locationName,
        timeOfDay: timeOfDay.toUpperCase(),
        summary,
        scriptContent,
        pageCountEighths,
        characters,
        props,
        wardrobe,
        vfxSfxNotes,
        status,
      };
      const result = upsertById(project.scenes, scene);
      await saveProject(project, dataDir);
      return jsonResult(result);
    },
  );

  server.registerTool(
    "parse_fountain_script",
    {
      title: "Parse Fountain Script",
      description: "Parse Fountain-formatted screenplay text into structured scenes, locations, and speaking characters, and import them into a project.",
      inputSchema: {
        projectId: z.string().min(1),
        scriptText: z.string().min(1).describe("Fountain screenplay text"),
        replaceExistingScenes: z.boolean().default(false).describe("If true, replaces existing scenes in the project"),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, scriptText, replaceExistingScenes, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      const startNum = replaceExistingScenes ? 1 : project.scenes.length + 1;
      const parsedScenes = parseFountainScript(scriptText, startNum);

      if (replaceExistingScenes) {
        project.scenes = parsedScenes;
      } else {
        for (const scene of parsedScenes) {
          upsertById(project.scenes, scene);
        }
      }

      // Auto-register newly discovered characters and locations if missing
      const existingCharNames = new Set(project.characters.map((c) => c.name.toUpperCase()));
      const existingLocNames = new Set(project.locations.map((l) => l.name.toUpperCase()));

      for (const scene of parsedScenes) {
        if (!existingLocNames.has(scene.locationName.toUpperCase())) {
          existingLocNames.add(scene.locationName.toUpperCase());
          project.locations.push({
            id: slugify(scene.locationName),
            name: scene.locationName,
            intExt: scene.intExt,
            timeOfDayDefault: scene.timeOfDay,
          });
        }
        for (const charName of scene.characters) {
          if (!existingCharNames.has(charName.toUpperCase())) {
            existingCharNames.add(charName.toUpperCase());
            project.characters.push({
              id: slugify(charName),
              name: charName,
              role: "supporting",
              description: "Imported from Fountain script",
            });
          }
        }
      }

      await saveProject(project, dataDir);
      return jsonResult({
        importedScenes: parsedScenes.length,
        totalScenes: project.scenes.length,
        scenes: parsedScenes.map((s) => ({
          id: s.id,
          sceneNumber: s.sceneNumber,
          slugline: s.slugline,
          pageCountEighths: s.pageCountEighths,
          characters: s.characters,
        })),
      });
    },
  );

  server.registerTool(
    "export_fountain_script",
    {
      title: "Export Fountain Script",
      description: "Export a project's scenes as a Fountain (.fountain) screenplay document.",
      inputSchema: {
        projectId: z.string().min(1),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      return textResult(exportFountainScript(project));
    },
  );

  // ---------------------------------------------------------------------------
  // Shot List & Storyboard Tools
  // ---------------------------------------------------------------------------

  server.registerTool(
    "add_shot",
    {
      title: "Add Shot",
      description: "Add a camera shot to a scene's shot list.",
      inputSchema: {
        projectId: z.string().min(1),
        sceneId: z.string().min(1),
        shotNumber: z.string().min(1).describe("e.g. 1A, 1B, 2"),
        shotSize: z
          .enum(["ECU", "CU", "MCU", "MS", "MLS", "LS", "ELS", "OTS", "POV", "TWO_SHOT", "INSERT"])
          .default("MS"),
        cameraAngle: z
          .enum(["eye_level", "high", "low", "dutch", "birds_eye", "worms_eye"])
          .default("eye_level"),
        cameraMovement: z
          .enum(["static", "pan", "tilt", "dolly", "track", "crane", "handheld", "steadicam", "drone"])
          .default("static"),
        lensMm: z.number().positive().optional(),
        description: z.string().min(1),
        durationSeconds: z.number().positive().default(5),
        audioNotes: z.string().optional(),
        lightingNotes: z.string().optional(),
        status: z.enum(["planned", "setup", "completed"]).default("planned"),
        dataDir: dataDirSchema,
      },
    },
    async ({
      projectId,
      sceneId,
      shotNumber,
      shotSize,
      cameraAngle,
      cameraMovement,
      lensMm,
      description,
      durationSeconds,
      audioNotes,
      lightingNotes,
      status,
      dataDir,
    }) => {
      const project = await loadProject(projectId, dataDir);
      const sceneExistsInProj = project.scenes.some((s) => s.id === sceneId);
      if (!sceneExistsInProj) {
        throw new Error(`Scene "${sceneId}" not found in project "${projectId}".`);
      }

      const shot: Shot = {
        id: `shot-${slugify(sceneId)}-${slugify(shotNumber)}`,
        sceneId,
        shotNumber,
        shotSize,
        cameraAngle,
        cameraMovement,
        lensMm,
        description,
        durationSeconds,
        audioNotes,
        lightingNotes,
        status,
      };
      const result = upsertById(project.shots, shot);
      await saveProject(project, dataDir);
      return jsonResult(result);
    },
  );

  server.registerTool(
    "update_shot",
    {
      title: "Update Shot",
      description: "Update a shot's status, framing, lens, or notes.",
      inputSchema: {
        projectId: z.string().min(1),
        shotId: z.string().min(1),
        status: z.enum(["planned", "setup", "completed"]).optional(),
        shotSize: z
          .enum(["ECU", "CU", "MCU", "MS", "MLS", "LS", "ELS", "OTS", "POV", "TWO_SHOT", "INSERT"])
          .optional(),
        cameraAngle: z
          .enum(["eye_level", "high", "low", "dutch", "birds_eye", "worms_eye"])
          .optional(),
        cameraMovement: z
          .enum(["static", "pan", "tilt", "dolly", "track", "crane", "handheld", "steadicam", "drone"])
          .optional(),
        lensMm: z.number().positive().optional(),
        description: z.string().optional(),
        durationSeconds: z.number().positive().optional(),
        audioNotes: z.string().optional(),
        lightingNotes: z.string().optional(),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, shotId, dataDir, ...updates }) => {
      const project = await loadProject(projectId, dataDir);
      const shot = project.shots.find((s) => s.id === shotId);
      if (!shot) {
        throw new Error(`Shot "${shotId}" not found in project "${projectId}".`);
      }
      for (const [key, value] of Object.entries(updates)) {
        if (value !== undefined) {
          (shot as unknown as Record<string, unknown>)[key] = value;
        }
      }
      await saveProject(project, dataDir);
      return jsonResult({ updated: true, shot });
    },
  );

  server.registerTool(
    "get_shot_list",
    {
      title: "Get Shot List",
      description: "Retrieve the shot list for a specific scene or the entire project.",
      inputSchema: {
        projectId: z.string().min(1),
        sceneId: z.string().optional().describe("Optional scene ID filter"),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, sceneId, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      const shots = sceneId ? project.shots.filter((s) => s.sceneId === sceneId) : project.shots;
      const totalDurationSeconds = shots.reduce((sum, s) => sum + s.durationSeconds, 0);
      return jsonResult({
        projectId,
        sceneId: sceneId ?? null,
        shotCount: shots.length,
        totalDurationSeconds,
        shots,
      });
    },
  );

  server.registerTool(
    "generate_storyboard_prompts",
    {
      title: "Generate Storyboard Prompts",
      description: "Generate structured visual storyboard prompts (composition, lens, angle, lighting, action) from project shots.",
      inputSchema: {
        projectId: z.string().min(1),
        sceneId: z.string().optional(),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, sceneId, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      const shots = sceneId ? project.shots.filter((s) => s.sceneId === sceneId) : project.shots;
      const frames = buildStoryboardPrompts(project, shots);
      return jsonResult({ projectId, frameCount: frames.length, frames });
    },
  );

  // ---------------------------------------------------------------------------
  // Scheduling & Call Sheet Tools
  // ---------------------------------------------------------------------------

  server.registerTool(
    "create_call_sheet",
    {
      title: "Create Call Sheet",
      description: "Create or update a production call sheet for a shoot day.",
      inputSchema: {
        projectId: z.string().min(1),
        id: z.string().optional(),
        shootDate: z.string().min(1).describe("YYYY-MM-DD"),
        dayNumber: z.number().int().min(1),
        title: z.string().min(1),
        generalCallTime: z.string().min(1).describe("e.g. 07:00"),
        locationId: z.string().optional(),
        locationName: z.string().min(1),
        weatherNotes: z.string().optional(),
        hospitalInfo: z.string().optional(),
        sceneIds: z.array(z.string()).default([]),
        crewCalls: z
          .array(
            z.object({
              role: z.string().min(1),
              name: z.string().min(1),
              callTime: z.string().min(1),
            }),
          )
          .default([]),
        castCalls: z
          .array(
            z.object({
              characterName: z.string().min(1),
              actorName: z.string().optional(),
              callTime: z.string().min(1),
              makeupTime: z.string().optional(),
              onSetTime: z.string().optional(),
            }),
          )
          .default([]),
        notes: z.string().optional(),
        dataDir: dataDirSchema,
      },
    },
    async ({
      projectId,
      id,
      shootDate,
      dayNumber,
      title,
      generalCallTime,
      locationId,
      locationName,
      weatherNotes,
      hospitalInfo,
      sceneIds,
      crewCalls,
      castCalls,
      notes,
      dataDir,
    }) => {
      const project = await loadProject(projectId, dataDir);
      const callSheet: CallSheet = {
        id: id ? slugify(id) : `day-${dayNumber}-${slugify(shootDate)}`,
        shootDate,
        dayNumber,
        title,
        generalCallTime,
        locationId,
        locationName,
        weatherNotes,
        hospitalInfo,
        sceneIds,
        crewCalls,
        castCalls,
        notes,
      };
      const result = upsertById(project.callSheets, callSheet);
      await saveProject(project, dataDir);
      return jsonResult(result);
    },
  );

  server.registerTool(
    "export_call_sheet_markdown",
    {
      title: "Export Call Sheet (Markdown)",
      description: "Export a formatted production call sheet in Markdown.",
      inputSchema: {
        projectId: z.string().min(1),
        callSheetId: z.string().min(1),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, callSheetId, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      const callSheet = project.callSheets.find((c) => c.id === callSheetId);
      if (!callSheet) {
        throw new Error(`Call sheet "${callSheetId}" not found in project "${projectId}".`);
      }
      return textResult(formatCallSheetMarkdown(project, callSheet));
    },
  );

  server.registerTool(
    "export_stripboard",
    {
      title: "Export Shooting Stripboard",
      description: "Group scenes by INT/EXT, time of day, and location to generate a shooting stripboard.",
      inputSchema: {
        projectId: z.string().min(1),
        dataDir: dataDirSchema,
      },
    },
    async ({ projectId, dataDir }) => {
      const project = await loadProject(projectId, dataDir);
      return textResult(formatStripboardMarkdown(project));
    },
  );

  // ---------------------------------------------------------------------------
  // MCP Resources & Prompts
  // ---------------------------------------------------------------------------

  server.registerResource(
    "project-json",
    new ResourceTemplate("filmcraft://project/{projectId}", { list: undefined }),
    {
      title: "Filmcraft Project JSON",
      description: "Full JSON state of a Filmcraft pre-production project",
      mimeType: "application/json",
    },
    async (uri, { projectId }) => {
      const id = Array.isArray(projectId) ? projectId[0] : projectId;
      const project = await loadProject(id);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(project, null, 2),
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "screenplay_scene_writer",
    {
      title: "Screenplay Scene Writer",
      description: "Draft a Fountain-formatted screenplay scene ready for import with parse_fountain_script.",
      argsSchema: {
        premise: z.string().describe("What happens in the scene"),
        characters: z.string().describe("Comma-separated character names"),
        tone: z.string().default("grounded drama").describe("Visual and emotional tone"),
      },
    },
    ({ premise, characters, tone }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: [
              `Write a screenplay scene in valid Fountain format.`,
              `Premise: ${premise}`,
              `Characters: ${characters}`,
              `Tone: ${tone}`,
              `Include a standard slugline (INT./EXT. LOCATION - TIME OF DAY), crisp visual action lines, and natural dialogue.`,
            ].join("\n"),
          },
        },
      ],
    }),
  );

  return server;
}
