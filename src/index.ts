#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createFilmcraftServer } from "./server.js";

async function main() {
  const server = createFilmcraftServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Filmcraft MCP fatal error:", err);
  process.exit(1);
});
