import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { findOnPath, runProcess, scriptCommand } from "../src/process.js";

test("runProcess captures stdout, stderr, and exit code", async () => {
  const res = await runProcess(process.execPath, [
    "-e",
    "process.stdout.write('out'); process.stderr.write('err'); process.exit(3);",
  ]);
  assert.equal(res.stdout, "out");
  assert.equal(res.stderr, "err");
  assert.equal(res.code, 3);
  assert.equal(res.timedOut, false);
  assert.equal(res.spawnError, undefined);
});

test("runProcess feeds stdin to the child", async () => {
  const res = await runProcess(
    process.execPath,
    [
      "-e",
      "let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>process.stdout.write(s.toUpperCase()));",
    ],
    { input: "hello" },
  );
  assert.equal(res.stdout, "HELLO");
  assert.equal(res.code, 0);
});

test("runProcess resolves with timedOut when the timeout expires", async () => {
  const started = Date.now();
  const res = await runProcess(
    process.execPath,
    ["-e", "setInterval(() => {}, 1000);"],
    { timeoutMs: 100 },
  );
  assert.equal(res.timedOut, true);
  assert.ok(Date.now() - started < 5000, "timed-out process should be killed promptly");
});

test("runProcess resolves with spawnError for a missing executable", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polymind-proc-"));
  try {
    const res = await runProcess(path.join(dir, "missing-binary"), []);
    assert.equal(res.code, null);
    assert.equal(res.timedOut, false);
    assert.ok(res.spawnError);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("findOnPath locates an executable in PATH and returns null when absent", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "polymind-path-"));
  try {
    const isWin = process.platform === "win32";
    const fileName = isWin ? "polymind-test-tool.cmd" : "polymind-test-tool";
    const filePath = path.join(dir, fileName);
    await fs.writeFile(filePath, isWin ? "@echo off\r\n" : "#!/bin/sh\nexit 0\n", "utf8");
    if (!isWin) await fs.chmod(filePath, 0o755);
    const env = { PATH: dir, PATHEXT: ".CMD;.EXE" };
    const found = findOnPath("polymind-test-tool", { env });
    assert.ok(found);
    assert.equal(
      isWin ? found.toLowerCase() : found,
      isWin ? filePath.toLowerCase() : filePath,
    );
    assert.equal(findOnPath("polymind-not-there", { env }), null);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("scriptCommand runs JS scripts with node and wraps cmd files on Windows", () => {
  const js = scriptCommand("C:\\tools\\fake-browse.mjs", ["--flag", "a b"], "win32");
  assert.equal(js.command, process.execPath);
  assert.deepEqual(js.args, ["C:\\tools\\fake-browse.mjs", "--flag", "a b"]);

  const direct = scriptCommand("C:\\tools\\browse.exe", ["status"], "win32");
  assert.equal(direct.command, "C:\\tools\\browse.exe");
  assert.deepEqual(direct.args, ["status"]);

  const cmd = scriptCommand("C:\\tools\\browse.cmd", ["status", "a b"], "win32");
  assert.equal(cmd.command.toLowerCase(), "cmd.exe");
  assert.deepEqual(cmd.args.slice(0, 3), ["/d", "/s", "/c"]);
  assert.match(cmd.args[3], /browse\.cmd/);
  assert.match(cmd.args[3], /status/);
  assert.match(cmd.args[3], /"a b"/);
});
