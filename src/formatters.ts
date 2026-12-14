import { CallSheet, FilmProject, Scene, Shot } from "./types.js";

/**
 * Formats 1/8th page counts into standard screenplay notation (e.g. "2 3/8 pages").
 */
export function formatPageEighths(totalEighths: number): string {
  const whole = Math.floor(totalEighths / 8);
  const rem = totalEighths % 8;
  if (whole === 0) return `${rem}/8 pages`;
  if (rem === 0) return `${whole} ${whole === 1 ? "page" : "pages"}`;
  return `${whole} ${rem}/8 pages`;
}

/**
 * Generates a production stripboard grouping scenes by INT/EXT, time of day, and location.
 */
export function formatStripboardMarkdown(project: FilmProject): string {
  if (project.scenes.length === 0) {
    return `# Stripboard: ${project.title}\n\nNo scenes found in project.`;
  }

  const groups = new Map<string, Scene[]>();
  for (const scene of project.scenes) {
    const key = `${scene.intExt} | ${scene.timeOfDay.toUpperCase()} | ${scene.locationName}`;
    const list = groups.get(key) ?? [];
    list.push(scene);
    groups.set(key, list);
  }

  const lines: string[] = [
    `# Stripboard: ${project.title}`,
    "",
    `Total Scenes: ${project.scenes.length} | Total Length: ${formatPageEighths(
      project.scenes.reduce((sum, s) => sum + s.pageCountEighths, 0),
    )}`,
    "",
  ];

  const sortedKeys = Array.from(groups.keys()).sort();
  for (const key of sortedKeys) {
    const scenes = groups.get(key)!;
    const groupEighths = scenes.reduce((sum, s) => sum + s.pageCountEighths, 0);
    lines.push(`## ${key} (${formatPageEighths(groupEighths)})`);
    lines.push("");
    lines.push("| Sc # | Slugline | Eighths | Cast | Status |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const s of scenes) {
      lines.push(
        `| ${s.sceneNumber} | ${s.slugline} | ${s.pageCountEighths}/8 | ${s.characters.join(", ") || "-"} | ${s.status} |`,
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

/**
 * Formats a CallSheet as a production-ready Markdown document.
 */
export function formatCallSheetMarkdown(project: FilmProject, callSheet: CallSheet): string {
  const sceneMap = new Map(project.scenes.map((s) => [s.id, s]));
  const scheduledScenes = callSheet.sceneIds
    .map((id) => sceneMap.get(id))
    .filter((s): s is Scene => Boolean(s));

  const lines: string[] = [
    `# CALL SHEET: ${project.title} - Day ${callSheet.dayNumber}`,
    "",
    `- **Title**: ${callSheet.title}`,
    `- **Shoot Date**: ${callSheet.shootDate}`,
    `- **General Call Time**: ${callSheet.generalCallTime}`,
    `- **Primary Location**: ${callSheet.locationName}`,
  ];

  if (callSheet.weatherNotes) lines.push(`- **Weather**: ${callSheet.weatherNotes}`);
  if (callSheet.hospitalInfo) lines.push(`- **Nearest Hospital**: ${callSheet.hospitalInfo}`);
  lines.push("", "## Scheduled Scenes", "");

  if (scheduledScenes.length === 0) {
    lines.push("No scenes linked to this call sheet.");
  } else {
    lines.push("| Sc # | Slugline | Eighths | Cast | Notes |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const s of scheduledScenes) {
      lines.push(
        `| ${s.sceneNumber} | ${s.slugline} | ${s.pageCountEighths}/8 | ${s.characters.join(", ") || "-"} | ${s.summary || "-"} |`,
      );
    }
  }

  lines.push("", "## Cast Calls", "");
  if (callSheet.castCalls.length === 0) {
    lines.push("No cast calls listed.");
  } else {
    lines.push("| Character | Actor | Call | Makeup/Wardrobe | On Set |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const c of callSheet.castCalls) {
      lines.push(
        `| ${c.characterName} | ${c.actorName ?? "TBD"} | ${c.callTime} | ${c.makeupTime ?? "-"} | ${c.onSetTime ?? "-"} |`,
      );
    }
  }

  lines.push("", "## Crew Calls", "");
  if (callSheet.crewCalls.length === 0) {
    lines.push("No crew calls listed.");
  } else {
    lines.push("| Role | Name | Call Time |");
    lines.push("| --- | --- | --- |");
    for (const cr of callSheet.crewCalls) {
      lines.push(`| ${cr.role} | ${cr.name} | ${cr.callTime} |`);
    }
  }

  if (callSheet.notes) {
    lines.push("", "## Production Notes", "", callSheet.notes);
  }

  return lines.join("\n");
}

/**
 * Generates structured visual storyboard frame prompts for a list of shots.
 */
export function buildStoryboardPrompts(project: FilmProject, shots: Shot[]) {
  const sceneMap = new Map(project.scenes.map((s) => [s.id, s]));
  return shots.map((shot) => {
    const scene = sceneMap.get(shot.sceneId);
    const lensPart = shot.lensMm ? `${shot.lensMm}mm lens` : "standard cinema lens";
    const sceneContext = scene
      ? `${scene.slugline} (${scene.intExt}, ${scene.timeOfDay})`
      : "Unspecified scene";
    const lighting = shot.lightingNotes ? `Lighting: ${shot.lightingNotes}.` : "";
    const prompt = [
      `Film storyboard frame, ${project.aspectRatio} aspect ratio, ${project.genre} tone.`,
      `Scene: ${sceneContext}.`,
      `Framing: ${shot.shotSize} shot, ${shot.cameraAngle.replace("_", " ")} angle, ${shot.cameraMovement} camera movement, ${lensPart}.`,
      `Action: ${shot.description}.`,
      lighting,
    ]
      .filter(Boolean)
      .join(" ");

    return {
      shotId: shot.id,
      sceneId: shot.sceneId,
      sceneNumber: scene?.sceneNumber ?? "?",
      shotNumber: shot.shotNumber,
      durationSeconds: shot.durationSeconds,
      prompt,
    };
  });
}
