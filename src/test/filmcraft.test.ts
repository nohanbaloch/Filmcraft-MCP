import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { exportFountainScript, parseFountainScript } from "../fountain.js";
import {
  buildStoryboardPrompts,
  formatCallSheetMarkdown,
  formatPageEighths,
  formatStripboardMarkdown,
} from "../formatters.js";
import { createFilmcraftServer } from "../server.js";

test("parseFountainScript parses sluglines, characters, and exports back", () => {
  const sample = `
INT. COFFEE SHOP - DAY

Rain taps the window. MAYA stares at an untouched espresso.

MAYA
You're twenty minutes late.

ELENA (O.S.)
Traffic on the bridge.

EXT. ALLEYWAY - NIGHT

ELENA runs through puddles, checking her watch.
`;

  const scenes = parseFountainScript(sample);
  assert.equal(scenes.length, 2);

  assert.equal(scenes[0].intExt, "INT");
  assert.equal(scenes[0].locationName, "COFFEE SHOP");
  assert.equal(scenes[0].timeOfDay, "DAY");
  assert.deepEqual(scenes[0].characters, ["MAYA", "ELENA"]);

  assert.equal(scenes[1].intExt, "EXT");
  assert.equal(scenes[1].locationName, "ALLEYWAY");
  assert.equal(scenes[1].timeOfDay, "NIGHT");
});

test("formatPageEighths formats standard screenplay fractions", () => {
  assert.equal(formatPageEighths(3), "3/8 pages");
  assert.equal(formatPageEighths(8), "1 page");
  assert.equal(formatPageEighths(19), "2 3/8 pages");
});

test("MCP server end-to-end workflow over InMemoryTransport", async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "filmcraft-test-"));
  const server = createFilmcraftServer();
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  try {
    const toolsList = await client.listTools();
    assert.ok(toolsList.tools.some((t) => t.name === "create_project"));
    assert.ok(toolsList.tools.some((t) => t.name === "parse_fountain_script"));
    assert.ok(toolsList.tools.some((t) => t.name === "create_call_sheet"));

    // 1. Create project
    const createRes = await client.callTool({
      name: "create_project",
      arguments: {
        title: "Neon Rain",
        logline: "A courier races against sunrise to deliver a mysterious reel.",
        genre: "Neo-Noir",
        format: "short",
        aspectRatio: "2.39:1",
        dataDir: tempDir,
      },
    });
    const created = JSON.parse((createRes.content as Array<{ text: string }>)[0].text);
    assert.equal(created.created, true);
    assert.equal(created.project.id, "neon-rain");

    // 2. Parse Fountain script
    const parseRes = await client.callTool({
      name: "parse_fountain_script",
      arguments: {
        projectId: "neon-rain",
        scriptText: `INT. DINER - NIGHT\n\nKAI slides a silver canister across the booth.\n\nKAI\nKeep it out of sight.\n`,
        dataDir: tempDir,
      },
    });
    const parsed = JSON.parse((parseRes.content as Array<{ text: string }>)[0].text);
    assert.equal(parsed.importedScenes, 1);
    const sceneId = parsed.scenes[0].id as string;

    // 3. Add shot & generate storyboard prompt
    await client.callTool({
      name: "add_shot",
      arguments: {
        projectId: "neon-rain",
        sceneId,
        shotNumber: "1A",
        shotSize: "CU",
        cameraAngle: "low",
        cameraMovement: "dolly",
        lensMm: 35,
        description: "Push in on the silver canister as neon reflects off the chrome.",
        durationSeconds: 6,
        lightingNotes: "Warm tungsten overhead vs cyan window neon",
        dataDir: tempDir,
      },
    });

    const sbRes = await client.callTool({
      name: "generate_storyboard_prompts",
      arguments: { projectId: "neon-rain", dataDir: tempDir },
    });
    const sb = JSON.parse((sbRes.content as Array<{ text: string }>)[0].text);
    assert.equal(sb.frameCount, 1);
    assert.match(sb.frames[0].prompt, /2\.39:1/);
    assert.match(sb.frames[0].prompt, /35mm lens/);

    // 4. Create & export call sheet
    await client.callTool({
      name: "create_call_sheet",
      arguments: {
        projectId: "neon-rain",
        shootDate: "2026-12-20",
        dayNumber: 1,
        title: "Night Diner Shoot",
        generalCallTime: "18:00",
        locationName: "Starlight Diner",
        sceneIds: [sceneId],
        castCalls: [{ characterName: "KAI", actorName: "J. Doe", callTime: "18:30" }],
        crewCalls: [{ role: "DP", name: "A. Smith", callTime: "17:30" }],
        dataDir: tempDir,
      },
    });

    const csRes = await client.callTool({
      name: "export_call_sheet_markdown",
      arguments: {
        projectId: "neon-rain",
        callSheetId: "day-1-2026-12-20",
        dataDir: tempDir,
      },
    });
    const csMd = (csRes.content as Array<{ text: string }>)[0].text;
    assert.match(csMd, /CALL SHEET: Neon Rain - Day 1/);
    assert.match(csMd, /Starlight Diner/);

    // 5. Export Fountain & Stripboard
    const fountainRes = await client.callTool({
      name: "export_fountain_script",
      arguments: { projectId: "neon-rain", dataDir: tempDir },
    });
    assert.match((fountainRes.content as Array<{ text: string }>)[0].text, /INT\. DINER - NIGHT/);

    const stripRes = await client.callTool({
      name: "export_stripboard",
      arguments: { projectId: "neon-rain", dataDir: tempDir },
    });
    assert.match((stripRes.content as Array<{ text: string }>)[0].text, /Stripboard: Neon Rain/);
  } finally {
    await client.close();
    await server.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  }
});

test("formatStripboardMarkdown and formatCallSheetMarkdown handle empty collections gracefully", () => {
  const emptyProj = {
    id: "empty",
    title: "Empty",
    logline: "",
    genre: "Drama",
    format: "short" as const,
    aspectRatio: "16:9",
    createdAt: "",
    updatedAt: "",
    characters: [],
    locations: [],
    scenes: [],
    shots: [],
    callSheets: [],
  };
  assert.match(formatStripboardMarkdown(emptyProj), /No scenes found/);
  assert.equal(buildStoryboardPrompts(emptyProj, []).length, 0);
  assert.match(exportFountainScript(emptyProj), /Title: Empty/);
  assert.match(
    formatCallSheetMarkdown(emptyProj, {
      id: "d1",
      shootDate: "2026-01-01",
      dayNumber: 1,
      title: "Day 1",
      generalCallTime: "07:00",
      locationName: "Studio A",
      sceneIds: [],
      crewCalls: [],
      castCalls: [],
    }),
    /No scenes linked/,
  );
});
