import fs from "node:fs";
import path from "node:path";

const stateFile = process.env.FAKE_BROWSE_STATE;
if (!stateFile) {
  process.stderr.write("FAKE_BROWSE_STATE is not set\n");
  process.exit(2);
}

const dir = path.dirname(stateFile);
const lockPath = path.join(dir, ".fake-browse.lock");
const callsPath = path.join(dir, "calls.jsonl");
const argv = process.argv.slice(2);

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function acquireLock() {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      const fd = fs.openSync(lockPath, "wx");
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      return;
    } catch (err) {
      const contention =
        err.code === "EEXIST" ||
        (process.platform === "win32" &&
          (err.code === "EPERM" || err.code === "EACCES" || err.code === "EBUSY"));
      if (!contention || Date.now() > deadline) throw err;
      sleepSync(5);
    }
  }
}

function withState(fn) {
  acquireLock();
  try {
    const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    const result = fn(state);
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
    return result;
  } finally {
    try {
      fs.unlinkSync(lockPath);
    } catch {
      // Ignore cleanup races.
    }
  }
}

function logEntry(entry) {
  fs.appendFileSync(callsPath, `${JSON.stringify({ ts: Date.now(), ...entry })}\n`);
}

function getFlag(name) {
  const index = argv.indexOf(name);
  return index >= 0 && index + 1 < argv.length ? argv[index + 1] : undefined;
}

let stdin = "";
if (argv[0] === "execute") {
  const fileIndex = argv.indexOf("--file");
  if (fileIndex >= 0 && argv[fileIndex + 1] === "-") {
    stdin = fs.readFileSync(0, "utf8");
  }
}

function findTab(state, tabArg) {
  return (state.tabs ?? []).find(
    (tab) => String(tab.tab) === String(tabArg) || tab.id === tabArg,
  );
}

function updateTabUrl(state, tabArg, url) {
  const tab = findTab(state, tabArg);
  if (tab) tab.url = url;
}

function readStateAtCall(state, tabArg) {
  const stateDir = process.env.POLYMIND_STATE_DIR;
  if (!stateDir) return undefined;
  const tab = findTab(state, tabArg);
  const label = `${tab?.id ?? ""} ${tabArg ?? ""}`;
  const match = /(claude|chatgpt|gemini)/i.exec(label);
  if (!match) return undefined;
  const chatbot = match[1].toLowerCase();
  try {
    return JSON.parse(
      fs.readFileSync(path.join(stateDir, "state", `${chatbot}.json`), "utf8"),
    );
  } catch {
    return null;
  }
}

function takeExecuteResponse(state, tabArg, marker) {
  const perTab = state.responsesByTab?.[tabArg]?.[marker];
  if (Array.isArray(perTab) && perTab.length > 0) return perTab.shift();
  const global = state.responses?.[marker];
  if (Array.isArray(global) && global.length > 0) return global.shift();
  if (state.defaultResponses && Object.prototype.hasOwnProperty.call(state.defaultResponses, marker)) {
    return state.defaultResponses[marker];
  }
  return undefined;
}

const ENVELOPE_KEYS = ["raw", "stdout", "stderr", "exitCode", "delayMs", "json"];

function normalizeExecuteEntry(entry, tabArg) {
  const isObject = entry !== null && typeof entry === "object" && !Array.isArray(entry);
  if (isObject && ENVELOPE_KEYS.some((key) => Object.prototype.hasOwnProperty.call(entry, key))) {
    const jsonValue = Object.prototype.hasOwnProperty.call(entry, "json") ? entry.json : undefined;
    const stdout =
      typeof entry.stdout === "string"
        ? entry.stdout
        : jsonValue !== undefined
          ? `tab: ${tabArg}\n\n${JSON.stringify(jsonValue)}\n`
          : "";
    return {
      delayMs: Number(entry.delayMs ?? 0),
      exitCode: Number(entry.exitCode ?? 0),
      stdout,
      stderr: typeof entry.stderr === "string" ? entry.stderr : "",
      jsonValue,
    };
  }
  return {
    delayMs: 0,
    exitCode: 0,
    stdout: `tab: ${tabArg}\n\n${JSON.stringify(entry)}\n`,
    stderr: "",
    jsonValue: entry,
  };
}

const command = argv[0] ?? "";

if (command === "status") {
  let delayMs = 0;
  const output = withState((state) => {
    logEntry({ kind: "status", args: argv });
    delayMs = Number(state.delays?.status ?? 0);
    return state.status ?? { connected: false, nextStep: null };
  });
  if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  process.stdout.write(JSON.stringify(output));
  process.exit(0);
}

if (command === "tabs") {
  const action = getFlag("--action") ?? "list";
  if (action === "new") {
    const id = getFlag("--id");
    const url = getFlag("--url");
    const group = getFlag("--group");
    let delayMs = 0;
    const output = withState((state) => {
      state.tabs ??= [];
      let tab = state.tabs.find((candidate) => candidate.id === id);
      if (!tab) {
        const nextId = String(state.nextTabId ?? 1000);
        state.nextTabId = Number(nextId) + 1;
        tab = { tab: nextId, id, url, title: id ?? "", group, busy: false };
        state.tabs.push(tab);
      }
      logEntry({ kind: "tabs.new", args: argv });
      delayMs = Number(state.delays?.["tabs.new"] ?? state.delays?.tabs ?? 0);
      return { tab: String(tab.tab), id: tab.id, url: tab.url };
    });
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    process.stdout.write(JSON.stringify(output));
    process.exit(0);
  }

  if (action === "close") {
    const tabArg = getFlag("--tab");
    let delayMs = 0;
    const output = withState((state) => {
      state.tabs ??= [];
      const index = state.tabs.findIndex(
        (tab) => String(tab.tab) === String(tabArg) || tab.id === tabArg,
      );
      if (index >= 0) state.tabs.splice(index, 1);
      logEntry({ kind: "tabs.close", args: argv, tab: tabArg });
      delayMs = Number(state.delays?.["tabs.close"] ?? state.delays?.tabs ?? 0);
      return { closed: [tabArg] };
    });
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    process.stdout.write(JSON.stringify(output));
    process.exit(0);
  }

  const group = getFlag("--group");
  let delayMs = 0;
  const output = withState((state) => {
    logEntry({ kind: "tabs", args: argv });
    delayMs = Number(state.delays?.tabs ?? 0);
    let tabs = state.tabs ?? [];
    if (group) tabs = tabs.filter((tab) => tab.group === group);
    return { tabs };
  });
  if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  process.stdout.write(JSON.stringify(output));
  process.exit(0);
}

if (command === "navigate") {
  const tabArg = getFlag("--tab");
  const url = argv[1];
  let delayMs = 0;
  const output = withState((state) => {
    const tab = findTab(state, tabArg);
    logEntry({ kind: "navigate", args: argv, tab: tabArg });
    delayMs = Number(state.delays?.navigate ?? 0);
    if (!tab) return { error: `tab not found: ${tabArg}` };
    tab.url = url;
    return { tab: String(tab.tab), url, title: tab.title ?? "", navigated: true };
  });
  if (output.error) {
    process.stderr.write(`Error: ${output.error}\n`);
    process.exit(1);
  }
  if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  process.stdout.write(JSON.stringify(output));
  process.exit(0);
}

if (command === "execute") {
  const tabArg = getFlag("--tab") ?? "";
  const markerMatch = /\/\*\s*(POLYMIND_PROBE|POLYMIND_SEND|POLYMIND_POLL|POLYMIND_TRANSCRIPT|POLYMIND_URL|POLYMIND_CONTROLS)\s*\*\//.exec(stdin);
  const marker = markerMatch ? markerMatch[1] : "UNKNOWN";

  const prepared = withState((state) => {
    const stateAtCall =
      marker === "POLYMIND_SEND" || marker === "POLYMIND_CONTROLS"
        ? readStateAtCall(state, tabArg)
        : undefined;
    const entry = takeExecuteResponse(state, tabArg, marker);
    if (entry === undefined) {
      logEntry({
        kind: "execute",
        marker,
        tab: tabArg,
        args: argv,
        stdin,
        stateAtCall,
      });
      return { error: `no scripted response for ${marker} on tab ${tabArg}` };
    }
    const normalized = normalizeExecuteEntry(entry, tabArg);
    if (
      normalized.jsonValue &&
      typeof normalized.jsonValue === "object" &&
      typeof normalized.jsonValue.url === "string"
    ) {
      updateTabUrl(state, tabArg, normalized.jsonValue.url);
    }
    logEntry({
      kind: "execute",
      marker,
      tab: tabArg,
      args: argv,
      stdin,
      stateAtCall,
    });
    return normalized;
  });

  if (prepared.error) {
    process.stderr.write(`Error: ${prepared.error}\n`);
    process.exit(1);
  }
  if (prepared.delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, prepared.delayMs));
  }
  if (prepared.stdout) process.stdout.write(prepared.stdout);
  if (prepared.stderr) process.stderr.write(prepared.stderr);
  process.exit(prepared.exitCode);
}

if (command === "handoff") {
  const tabArg = getFlag("--tab") ?? "";
  const message = argv[1] ?? "";
  const timeoutSeconds = getFlag("--timeoutSeconds");
  const prepared = withState((state) => {
    let entry;
    const perTab = state.handoffsByTab?.[tabArg];
    if (Array.isArray(perTab) && perTab.length > 0) entry = perTab.shift();
    else if (Array.isArray(state.handoffs) && state.handoffs.length > 0) entry = state.handoffs.shift();
    else entry = state.defaultHandoff ?? { outcome: "continued" };
    logEntry({
      kind: "handoff",
      args: argv,
      tab: tabArg,
      message,
      timeoutSeconds: timeoutSeconds !== undefined ? Number(timeoutSeconds) : undefined,
    });
    return entry;
  });
  const outcome = typeof prepared === "string" ? prepared : prepared.outcome;
  const exitCode =
    typeof prepared === "object" && prepared !== null && prepared.exitCode !== undefined
      ? Number(prepared.exitCode)
      : outcome === "timeout"
        ? 1
        : 0;
  if (typeof prepared === "object" && prepared !== null && prepared.delayMs) {
    await new Promise((resolve) => setTimeout(resolve, Number(prepared.delayMs)));
  }
  process.stdout.write(JSON.stringify({ outcome, tab: tabArg }));
  process.exit(exitCode);
}

process.stderr.write(`Error: unknown command ${command}\n`);
process.exit(1);
