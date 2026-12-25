import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONTROL_STATUSES,
  THINKING_LEVELS,
  getControlMetadata,
  validateControlSelection,
  type ChatbotId,
} from "../src/controls.js";
import { CHATBOT_IDS } from "../src/chatbots.js";

const HINT =
  "Call list_chatbots to inspect advertised model and thinking controls, choose an advertised value, or omit the setting and retry.";

test("THINKING_LEVELS and CONTROL_STATUSES have exact values", () => {
  assert.deepEqual(THINKING_LEVELS, ["off", "low", "medium", "high"]);
  assert.deepEqual(CONTROL_STATUSES, ["live", "research", "unsupported"]);
});

test("every chatbot returns valid metadata with explicit effective thinking per option", () => {
  for (const id of CHATBOT_IDS) {
    const metadata = getControlMetadata(id);
    assert.ok(CONTROL_STATUSES.includes(metadata.model.status), `${id} model status`);
    assert.ok(CONTROL_STATUSES.includes(metadata.thinking.status), `${id} thinking status`);
    for (const level of metadata.thinking.levels) {
      assert.ok(THINKING_LEVELS.includes(level), `${id} thinking level ${level}`);
    }
    if (metadata.thinking.status === "unsupported") {
      assert.deepEqual(metadata.thinking.levels, [], `${id} unsupported thinking levels empty`);
    }
    if (metadata.model.status === "unsupported") {
      assert.deepEqual(metadata.model.options, [], `${id} unsupported model options empty`);
    }
    const ids = metadata.model.options.map((option) => option.id);
    assert.equal(new Set(ids).size, ids.length, `${id} model ids unique`);
    for (const option of metadata.model.options) {
      assert.ok(option.id.length > 0, `${id} model id non-empty`);
      assert.ok(option.label.length > 0, `${id} model label non-empty`);
      assert.ok(option.thinking, `${id} option ${option.id} thinking present`);
      assert.ok(
        CONTROL_STATUSES.includes(option.thinking.status),
        `${id} option ${option.id} thinking status`,
      );
      for (const level of option.thinking.levels) {
        assert.ok(THINKING_LEVELS.includes(level), `${id} option ${option.id} level ${level}`);
      }
      if (option.thinking.status === "unsupported") {
        assert.deepEqual(option.thinking.levels, [], `${id} option ${option.id} unsupported levels empty`);
      }
    }
  }
});

test("catalog matches exact calibration table", () => {
  const expected: Record<
    ChatbotId,
    {
      modelStatus: string;
      options: Array<{ id: string; label: string; thinkingStatus: string; thinkingLevels: string[] }>;
      thinkingStatus: string;
      thinkingLevels: string[];
    }
  > = {
    claude: {
      modelStatus: "live",
      options: [
        { id: "sonnet-5.6", label: "Sonnet 5.6", thinkingStatus: "live", thinkingLevels: ["low", "medium", "high"] },
        { id: "haiku-5.5", label: "Haiku 5.5", thinkingStatus: "research", thinkingLevels: ["low", "medium", "high"] },
        { id: "sonnet-5.5", label: "Sonnet 5.5", thinkingStatus: "research", thinkingLevels: ["low", "medium", "high"] },
        { id: "sonnet-5", label: "Sonnet 5", thinkingStatus: "research", thinkingLevels: ["low", "medium", "high"] },
      ],
      thinkingStatus: "live",
      thinkingLevels: ["low", "medium", "high"],
    },
    chatgpt: {
      modelStatus: "research",
      options: [],
      thinkingStatus: "live",
      thinkingLevels: ["off", "high"],
    },
    gemini: {
      modelStatus: "live",
      options: [
        { id: "auto", label: "Auto", thinkingStatus: "unsupported", thinkingLevels: [] },
        { id: "helium", label: "Everyday help (Helium)", thinkingStatus: "unsupported", thinkingLevels: [] },
        { id: "neon", label: "Deeper analysis (Neon)", thinkingStatus: "unsupported", thinkingLevels: [] },
        { id: "carbon", label: "Code and complex work (Carbon)", thinkingStatus: "unsupported", thinkingLevels: [] },
      ],
      thinkingStatus: "unsupported",
      thinkingLevels: [],
    },
    qwen: {
      modelStatus: "research",
      options: [
        { id: "qwen3.7-plus", label: "Qwen3.7-Plus", thinkingStatus: "live", thinkingLevels: ["off", "high"] },
        { id: "qwen3.8-max", label: "Qwen3.8-Max", thinkingStatus: "live", thinkingLevels: ["off", "high"] },
      ],
      thinkingStatus: "live",
      thinkingLevels: ["off", "high"],
    },
    zai: {
      modelStatus: "live",
      options: [
        { id: "glm-5.4", label: "GLM-5.4", thinkingStatus: "research", thinkingLevels: [] },
        { id: "glm-5.3-flash", label: "GLM-5.3-Flash", thinkingStatus: "research", thinkingLevels: [] },
        { id: "glm-5.3", label: "GLM-5.3", thinkingStatus: "research", thinkingLevels: [] },
      ],
      thinkingStatus: "research",
      thinkingLevels: [],
    },
    deepseek: {
      modelStatus: "research",
      options: [],
      thinkingStatus: "research",
      thinkingLevels: [],
    },
    kimi: {
      modelStatus: "research",
      options: [],
      thinkingStatus: "research",
      thinkingLevels: [],
    },
    kimiai: {
      modelStatus: "research",
      options: [],
      thinkingStatus: "research",
      thinkingLevels: [],
    },
    grok: {
      modelStatus: "live",
      options: [
        { id: "fast", label: "Fast", thinkingStatus: "unsupported", thinkingLevels: [] },
        { id: "build", label: "Build", thinkingStatus: "unsupported", thinkingLevels: [] },
        { id: "auto", label: "Auto", thinkingStatus: "unsupported", thinkingLevels: [] },
        { id: "expert", label: "Expert", thinkingStatus: "unsupported", thinkingLevels: [] },
        { id: "heavy", label: "Heavy", thinkingStatus: "unsupported", thinkingLevels: [] },
      ],
      thinkingStatus: "unsupported",
      thinkingLevels: [],
    },
    perplexity: {
      modelStatus: "research",
      options: [],
      thinkingStatus: "research",
      thinkingLevels: [],
    },
    mistral: {
      modelStatus: "research",
      options: [],
      thinkingStatus: "research",
      thinkingLevels: [],
    },
    copilot: {
      modelStatus: "research",
      options: [],
      thinkingStatus: "research",
      thinkingLevels: [],
    },
    aistudio: {
      modelStatus: "research",
      options: [
        { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", thinkingStatus: "live", thinkingLevels: ["low", "medium", "high"] },
      ],
      thinkingStatus: "live",
      thinkingLevels: ["low", "medium", "high"],
    },
    suno: {
      modelStatus: "research",
      options: [],
      thinkingStatus: "research",
      thinkingLevels: [],
    },
  };

  assert.deepEqual([...CHATBOT_IDS].sort(), Object.keys(expected).sort());
  for (const id of CHATBOT_IDS) {
    const metadata = getControlMetadata(id);
    const exp = expected[id];
    assert.equal(metadata.model.status, exp.modelStatus, `${id} model.status`);
    assert.equal(metadata.thinking.status, exp.thinkingStatus, `${id} thinking.status`);
    assert.deepEqual(metadata.thinking.levels, exp.thinkingLevels, `${id} thinking.levels`);
    assert.deepEqual(
      metadata.model.options.map((option) => ({
        id: option.id,
        label: option.label,
        thinkingStatus: option.thinking.status,
        thinkingLevels: option.thinking.levels,
      })),
      exp.options,
      `${id} model options`,
    );
  }
});

test("getControlMetadata returns a fresh clone that cannot mutate the catalog", () => {
  const before = JSON.parse(JSON.stringify(getControlMetadata("claude"))) as ReturnType<
    typeof getControlMetadata
  >;
  const mutated = getControlMetadata("claude");
  mutated.thinking.levels.push("off");
  mutated.thinking.note = "mutated";
  mutated.model.note = "mutated";
  mutated.model.options[0]!.thinking.levels.push("off");
  mutated.model.options[0]!.thinking.note = "mutated";
  mutated.model.options[0]!.label = "Mutated";
  mutated.model.options.pop();
  mutated.model.options.push({
    id: "mutated",
    label: "Mutated",
    thinking: { status: "live", levels: ["off"] },
  });

  const refetched = getControlMetadata("claude");
  assert.deepEqual(refetched, before);
  // Mutating site-level levels must not leak into per-option effective thinking either.
  const qwen = getControlMetadata("qwen");
  const qwenLevels = [...qwen.thinking.levels];
  qwen.thinking.levels.push("low");
  assert.deepEqual(getControlMetadata("qwen").thinking.levels, qwenLevels);
});

test("notes describe calibration honestly", () => {
  assert.match(getControlMetadata("claude").thinking.note ?? "", /Effort/);
  assert.match(getControlMetadata("claude").thinking.note ?? "", /Sonnet 5\.6/);
  assert.match(getControlMetadata("claude").model.options[1]!.thinking.note ?? "", /research/i);
  assert.match(getControlMetadata("chatgpt").thinking.note ?? "", /binary toggle/);
  assert.match(getControlMetadata("chatgpt").thinking.note ?? "", /no low\/medium/);
  assert.match(getControlMetadata("gemini").thinking.note ?? "", /no separate thinking control/i);
  assert.match(getControlMetadata("grok").thinking.note ?? "", /no separate thinking control/i);
  assert.match(getControlMetadata("qwen").thinking.note ?? "", /Auto/);
  assert.match(getControlMetadata("qwen").thinking.note ?? "", /Fast.*off/);
  assert.match(getControlMetadata("qwen").thinking.note ?? "", /Thinking.*high/);
  assert.match(getControlMetadata("qwen").model.note ?? "", /research/i);
  assert.match(getControlMetadata("zai").thinking.note ?? "", /Effort/);
  assert.match(getControlMetadata("zai").thinking.note ?? "", /uncalibrated/);
  for (const id of ["deepseek", "perplexity", "mistral", "copilot", "kimi", "kimiai", "suno"] as const) {
    assert.match(getControlMetadata(id).model.note ?? "", /not live-calibrated/i);
    assert.match(getControlMetadata(id).thinking.note ?? "", /not live-calibrated/i);
  }
  assert.match(getControlMetadata("aistudio").model.note ?? "", /observed current model/);
  assert.match(getControlMetadata("aistudio").thinking.note ?? "", /Thinking Level.*live|live.*Thinking Level/i);
});

test("validation accepts empty, undefined, and every advertised combination", () => {
  for (const id of CHATBOT_IDS) {
    assert.deepEqual(validateControlSelection(id), { ok: true, selection: null });
    assert.deepEqual(validateControlSelection(id, undefined), { ok: true, selection: null });
    assert.deepEqual(validateControlSelection(id, {}), { ok: true, selection: null });

    const metadata = getControlMetadata(id);
    for (const option of metadata.model.options) {
      const modelOnly = validateControlSelection(id, { model: option.id });
      assert.equal(modelOnly.ok, true, `${id} model ${option.id} alone`);
      if (modelOnly.ok) {
        assert.deepEqual(modelOnly.selection?.controls.map((c) => c.control), ["model"]);
      }
      for (const level of option.thinking.levels) {
        const both = validateControlSelection(id, { model: option.id, thinking: level });
        assert.equal(both.ok, true, `${id} model ${option.id} + thinking ${level}`);
        if (both.ok) {
          assert.deepEqual(both.selection?.controls.map((c) => c.control), ["model", "thinking"]);
        }
      }
    }
    for (const level of metadata.thinking.levels) {
      const thinkingOnly = validateControlSelection(id, { thinking: level });
      assert.equal(thinkingOnly.ok, true, `${id} thinking ${level} alone`);
      if (thinkingOnly.ok) {
        assert.deepEqual(thinkingOnly.selection?.controls.map((c) => c.control), ["thinking"]);
      }
    }
  }

  const claudeBoth = validateControlSelection("claude", { model: "sonnet-5.6", thinking: "high" });
  assert.equal(claudeBoth.ok, true);
  if (claudeBoth.ok) {
    assert.deepEqual(claudeBoth.selection?.controls.map((c) => c.control), ["model", "thinking"]);
  }
});

test("validation rejects unknown, empty, and unsupported values before any browser action", () => {
  const cases: Array<{ id: ChatbotId; selection: Parameters<typeof validateControlSelection>[1]; message: string }> = [
    {
      id: "claude",
      selection: { model: "Sonnet 5.6" },
      message:
        "Unknown model for Claude. Advertised model ids: sonnet-5.6, haiku-5.5, sonnet-5.5, sonnet-5.",
    },
    {
      id: "claude",
      selection: { model: "gpt-4" },
      message:
        "Unknown model for Claude. Advertised model ids: sonnet-5.6, haiku-5.5, sonnet-5.5, sonnet-5.",
    },
    {
      id: "claude",
      selection: { model: "" },
      message:
        "Unknown model for Claude. Advertised model ids: sonnet-5.6, haiku-5.5, sonnet-5.5, sonnet-5.",
    },
    {
      id: "chatgpt",
      selection: { model: "gpt-5" },
      message: "ChatGPT does not advertise any model options; omit model and retry.",
    },
    {
      id: "gemini",
      selection: { thinking: "high" },
      message: "Gemini does not expose a supported thinking control.",
    },
    {
      id: "claude",
      selection: { thinking: "off" },
      message: 'Claude does not advertise thinking level "off". Advertised levels: low, medium, high.',
    },
    {
      id: "qwen",
      selection: { model: "qwen3.8-max", thinking: "medium" },
      message:
        'Qwen model qwen3.8-max does not advertise thinking level "medium". Advertised levels: off, high.',
    },
    {
      id: "zai",
      selection: { thinking: "high" },
      message: "Z.ai does not advertise any thinking levels; omit thinking and retry.",
    },
    {
      id: "suno",
      selection: { model: "v4" },
      message: "Suno does not advertise any model options; omit model and retry.",
    },
  ];

  for (const { id, selection, message } of cases) {
    const result = validateControlSelection(id, selection);
    assert.deepEqual(result, { ok: false, message, hint: HINT }, `${id} ${JSON.stringify(selection)}`);
    if (!result.ok) {
      assert.match(result.hint, /list_chatbots/);
      assert.match(result.hint, /omit/);
    }
  }

  // Claude research per-model override advertises low|medium|high.
  const override = validateControlSelection("claude", { model: "haiku-5.5", thinking: "high" });
  assert.equal(override.ok, true);
  if (override.ok) {
    assert.deepEqual(override.selection?.controls.map((c) => c.control), ["model", "thinking"]);
  }
});

test("resolved plan contains recipes and labels, never the raw model id", () => {
  const result = validateControlSelection("qwen", { model: "qwen3.8-max", thinking: "high" });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const serialized = JSON.stringify(result.selection);
  assert.equal(serialized.includes("qwen3.8-max"), false);
  assert.match(serialized, /Qwen3\.8-Max/);
  assert.match(serialized, /Thinking/);
  assert.deepEqual(result.selection?.controls.map((c) => c.control), ["model", "thinking"]);
  for (const control of result.selection?.controls ?? []) {
    assert.ok(control.recipe.actions.length > 0);
    assert.ok(control.recipe.verify);
  }
});
