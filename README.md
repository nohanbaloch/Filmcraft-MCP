# Filmcraft MCP

Pre-production Model Context Protocol (MCP) server built for **Artcraft FilmCraft**.

## What It Is For

`Filmcraft-mcp` adds the screenwriting and pre-production layer for **Artcraft FilmCraft**, giving AI agents structured tools to take a film or video project from concept to shoot-ready paperwork (stored as portable JSON files):

- **Story Bible**: Manage projects, characters, arcs, wardrobe notes, and filming locations.
- **Screenwriting**: Draft, import, and export standard `.fountain` screenplays with automatic scene, character, and page-eighth breakdowns.
- **Cinematography & Storyboards**: Build scene-by-scene shot lists (framing, lens, angle, movement, runtime) and generate structured storyboard prompts.
- **Scheduling & Production**: Group scenes into shooting stripboards and export Markdown daily call sheets.

## Software It Connects To

- **Artcraft FilmCraft (via `filmcraft-editor` MCP & Antigravity)**: Built specifically as the pre-production companion to the **Artcraft FilmCraft** desktop video editor—bridging story bibles, shot lists, and storyboard prompts into Artcraft FilmCraft sequences and live timeline editing.
- **Antigravity (and MCP Clients)**: Runs over `stdio` so Antigravity can manage project data via tools, the `filmcraft://project/{projectId}` resource, and the `screenplay_scene_writer` prompt.
- **Blender (`blender` MCP, optional)**: Bridges shot lists (focal length, camera angle, movement) into 3D camera blocking and viewport previs renders.
- **Fountain Screenwriting Tools**: Exports standard `.fountain` files compatible with Highland, Beat, Slugline, Fade In, and Final Draft.

## Features

- **Project Management**: Create and manage film projects (`create_project`, `list_projects`, `get_project_summary`).
- **Screenwriting & Breakdowns**: Manage characters, locations, and scenes (`upsert_character`, `upsert_location`, `upsert_scene`), plus Fountain screenplay import/export (`parse_fountain_script`, `export_fountain_script`).
- **Shot Lists & Storyboards**: Build camera shot lists (`add_shot`, `update_shot`, `get_shot_list`) and generate structured storyboard prompts (`generate_storyboard_prompts`).
- **Scheduling & Call Sheets**: Group scenes into shooting stripboards (`export_stripboard`) and create/export production call sheets (`create_call_sheet`, `export_call_sheet_markdown`).
- **MCP Resource & Prompt**: Exposes `filmcraft://project/{projectId}` and the `screenplay_scene_writer` prompt.

## Setup

```bash
npm install
npm run build
npm test
```

## Configuration

Projects are stored as JSON files in `FILMCRAFT_DATA_DIR` (defaults to `./.filmcraft` in the working directory, or overridden per tool call via `dataDir`).

Example Antigravity `mcp_config.json` entry:

```json
{
  "mcpServers": {
    "filmcraft": {
      "command": "node",
      "args": ["c:\\Workspace\\Filmcraft-mcp\\build\\index.js"],
      "env": {
        "FILMCRAFT_DATA_DIR": "c:\\Workspace\\Filmcraft-mcp\\.filmcraft"
      }
    }
  }
}
```

## Antigravity Plugin & Skills

The Antigravity plugin bundle (manifest, custom icon, and 8 workflow skills) lives in the separate `Filmcraft-plugin` project (`../Filmcraft-plugin`).

> **Note:** `filmcraft` handles pre-production (scripts, shot lists, storyboards, stripboards, call sheets). Timeline video editing and live UI control use the `filmcraft-editor` MCP server for Artcraft FilmCraft.
