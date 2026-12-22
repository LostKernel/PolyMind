import fs from "node:fs";
import path from "node:path";

const stateFile = process.env.FAKE_OPENCODE_STATE;
if (!stateFile) {
  process.stderr.write("FAKE_OPENCODE_STATE is not set\n");
  process.exit(2);
}

const args = process.argv.slice(2);
const sessionArg = args.find((arg) => arg.startsWith("/api/session/"));
const sessionID = sessionArg
  ? decodeURIComponent(sessionArg.slice("/api/session/".length))
  : null;

const dir = path.dirname(stateFile);
fs.appendFileSync(
  path.join(dir, "calls.jsonl"),
  `${JSON.stringify({ ts: Date.now(), args, sessionID })}\n`,
);

let state = {};
try {
  state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
} catch {
  state = {};
}
const sessions = state.sessions ?? {};
let response = sessionID !== null ? sessions[sessionID] : undefined;
if (response === undefined) {
  response = sessions["*"] ?? { exitCode: 1, stderr: "Error: session not found\n" };
}

if (response.delayMs) {
  await new Promise((resolve) => setTimeout(resolve, Number(response.delayMs)));
}
const stdout =
  response.stdout !== undefined
    ? typeof response.stdout === "string"
      ? response.stdout
      : JSON.stringify(response.stdout)
    : "";
if (stdout) process.stdout.write(stdout);
if (response.stderr) process.stderr.write(response.stderr);
process.exit(response.exitCode ?? 0);
