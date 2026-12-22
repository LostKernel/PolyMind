#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createPolyMindServer } from "./server.js";

async function main(): Promise<void> {
  const server = createPolyMindServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.stack ?? err.message : String(err);
  process.stderr.write(`polymind failed to start: ${message}\n`);
  process.exitCode = 1;
});
