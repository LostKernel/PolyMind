import { Client, type CallToolResult } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ChatbotId } from "../src/chatbots.js";
import type { ChatbotState } from "../src/state.js";

const fakeBrowse = fileURLToPath(new URL("./fake-browse.mjs", import.meta.url));
const fakeOpencode = fileURLToPath(new URL("./fake-opencode.mjs", import.meta.url));
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export interface HarnessOptions {
  browse?: Record<string, unknown>;
  opencode?: Record<string, unknown>;
  initialStates?: Partial<Record<ChatbotId, ChatbotState>>;
  env?: Record<string, string>;
}

export interface CallOptions {
  sessionID?: string;
  meta?: Record<string, unknown>;
}

export interface JsonCallResult<T> {
  data: T;
  raw: CallToolResult;
  isError: boolean;
}

export interface TestHarness {
  dir: string;
  stateDir: string;
  browseStateFile: string;
  opencodeStateFile: string;
  client: Client;
  transport: StdioClientTransport;
  callTool(name: string, args?: Record<string, unknown>, opts?: CallOptions): Promise<CallToolResult>;
  callJson<T = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>,
    opts?: CallOptions,
  ): Promise<JsonCallResult<T>>;
  readBrowseState(): Promise<Record<string, unknown>>;
  writeBrowseState(state: Record<string, unknown>): Promise<void>;
  readBrowseCalls(): Promise<Array<Record<string, unknown>>>;
  readOpencodeCalls(): Promise<Array<Record<string, unknown>>>;
  readState(chatbot: ChatbotId): Promise<ChatbotState | null>;
  writeState(chatbot: ChatbotId, state: ChatbotState): Promise<void>;
  stderrText(): string;
  close(): Promise<void>;
}

function baseEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value !== "string") continue;
    if (key.startsWith("POLYMIND_")) continue;
    if (key === "FAKE_BROWSE_STATE" || key === "FAKE_OPENCODE_STATE") continue;
    env[key] = value;
  }
  return env;
}

async function readJsonLines(file: string): Promise<Array<Record<string, unknown>>> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return raw
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  } catch {
    return [];
  }
}

export function textOf(result: CallToolResult): string {
  const block = result.content.find((entry) => entry.type === "text");
  return block && block.type === "text" ? block.text : "";
}

export async function startHarness(options: HarnessOptions = {}): Promise<TestHarness> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polymind-server-"));
  const stateDir = path.join(dir, "appdata");
  const browseDir = path.join(dir, "browse");
  const opencodeDir = path.join(dir, "opencode");
  await fs.mkdir(browseDir, { recursive: true });
  await fs.mkdir(opencodeDir, { recursive: true });
  const browseStateFile = path.join(browseDir, "state.json");
  const opencodeStateFile = path.join(opencodeDir, "state.json");
  const browseState = options.browse ?? {
    status: { connected: true, nextStep: null },
    tabs: [],
  };
  const opencodeState = options.opencode ?? {
    sessions: {
      ses_1: {
        stdout: {
          data: {
            projectID: "proj_1",
            location: { directory: "C:\\work\\app" },
          },
        },
      },
    },
  };
  await fs.writeFile(browseStateFile, JSON.stringify(browseState, null, 2), "utf8");
  await fs.writeFile(opencodeStateFile, JSON.stringify(opencodeState, null, 2), "utf8");

  if (options.initialStates) {
    await fs.mkdir(path.join(stateDir, "state"), { recursive: true });
    for (const [chatbot, state] of Object.entries(options.initialStates)) {
      if (!state) continue;
      await fs.writeFile(
        path.join(stateDir, "state", `${chatbot}.json`),
        `${JSON.stringify(state, null, 2)}\n`,
        "utf8",
      );
    }
  }

  const env: Record<string, string> = {
    ...baseEnv(),
    FAKE_BROWSE_STATE: browseStateFile,
    FAKE_OPENCODE_STATE: opencodeStateFile,
    POLYMIND_STATE_DIR: stateDir,
    POLYMIND_BROWSE_BIN: fakeBrowse,
    POLYMIND_OPENCODE_BIN: fakeOpencode,
    POLYMIND_POLL_MS: "5",
    ...(options.env ?? {}),
  };

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", "src/index.ts"],
    cwd: repoRoot,
    env,
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.setEncoding("utf8");
  transport.stderr?.on("data", (chunk: string) => {
    stderr += chunk;
  });

  const client = new Client({ name: "polymind-test-client", version: "1.0.0" });

  const harness: TestHarness = {
    dir,
    stateDir,
    browseStateFile,
    opencodeStateFile,
    client,
    transport,
    async callTool(name, args = {}, opts = {}) {
      const meta = { ...(opts.meta ?? {}) };
      if (opts.sessionID) meta["ai.opencode/sessionID"] = opts.sessionID;
      const params: Record<string, unknown> = { name, arguments: args };
      if (Object.keys(meta).length > 0) params._meta = meta;
      return client.callTool(params as Parameters<Client["callTool"]>[0]);
    },
    async callJson<T = Record<string, unknown>>(name, args = {}, opts = {}) {
      const raw = await harness.callTool(name, args, opts);
      const text = textOf(raw);
      let data: T;
      try {
        data = JSON.parse(text) as T;
      } catch {
        throw new Error(`Expected JSON from ${name}, got: ${text}`);
      }
      return { data, raw, isError: raw.isError === true };
    },
    async readBrowseState() {
      return JSON.parse(await fs.readFile(browseStateFile, "utf8")) as Record<string, unknown>;
    },
    async writeBrowseState(state) {
      await fs.writeFile(browseStateFile, JSON.stringify(state, null, 2), "utf8");
    },
    async readBrowseCalls() {
      return readJsonLines(path.join(browseDir, "calls.jsonl"));
    },
    async readOpencodeCalls() {
      return readJsonLines(path.join(opencodeDir, "calls.jsonl"));
    },
    async readState(chatbot) {
      try {
        return JSON.parse(
          await fs.readFile(path.join(stateDir, "state", `${chatbot}.json`), "utf8"),
        ) as ChatbotState;
      } catch {
        return null;
      }
    },
    async writeState(chatbot, state) {
      await fs.mkdir(path.join(stateDir, "state"), { recursive: true });
      await fs.writeFile(
        path.join(stateDir, "state", `${chatbot}.json`),
        `${JSON.stringify(state, null, 2)}\n`,
        "utf8",
      );
    },
    stderrText() {
      return stderr;
    },
    async close() {
      try {
        await client.close();
      } catch {
        // Ignore shutdown races.
      }
      try {
        await transport.close();
      } catch {
        // Ignore shutdown races.
      }
      await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };

  try {
    await client.connect(transport);
  } catch (err) {
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
    const detail = stderr.trim();
    throw new Error(
      `Failed to connect to PolyMind server: ${err instanceof Error ? err.message : String(err)}${detail ? `\nstderr: ${detail}` : ""}`,
    );
  }
  return harness;
}
