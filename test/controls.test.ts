import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CONTROL_STATUSES,
  THINKING_LEVELS,
  applyControlsOnPage,
  buildApplyControlsScript,
  getControlMetadata,
  validateControlSelection,
  type ChatbotId,
  type ControlPage,
  type ControlRecipe,
  type ResolvedControlSelection,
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

// --- Fake page/DOM helpers for the DOM control engine ---

interface FakeNodeInit {
  text?: string;
  ariaLabel?: string;
  title?: string;
  attrs?: Record<string, string>;
  visible?: boolean;
}

type FakeNode = {
  innerText: string;
  textContent: string;
  visible: boolean;
  attrs: Record<string, string>;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  getBoundingClientRect(): { width: number; height: number };
};

function fakeNode(init: FakeNodeInit = {}): FakeNode {
  const attrs: Record<string, string> = { ...(init.attrs ?? {}) };
  if (init.ariaLabel !== undefined) attrs["aria-label"] = init.ariaLabel;
  if (init.title !== undefined) attrs["title"] = init.title;
  const node: FakeNode = {
    innerText: init.text ?? "",
    textContent: init.text ?? "",
    visible: init.visible ?? true,
    attrs,
    getAttribute(name: string) {
      return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name]! : null;
    },
    setAttribute(name: string, value: string) {
      attrs[name] = value;
    },
    getBoundingClientRect() {
      return node.visible ? { width: 10, height: 10 } : { width: 0, height: 0 };
    },
  };
  return node;
}

function setNodeText(node: FakeNode, text: string): void {
  node.innerText = text;
  node.textContent = text;
}

type FakeActionRecord = {
  kind: "click" | "hover";
  selector: string;
  index: number;
  timeout?: number;
};

interface FakePageOptions {
  nodes?: Record<string, FakeNode[]>;
  onAction?: (kind: "click" | "hover", selector: string, index: number) => void;
  onWait?: (waitCount: number) => void;
  escapeThrows?: boolean;
  actionThrows?: (kind: "click" | "hover", selector: string, index: number) => boolean;
}

function createFakePage(options: FakePageOptions = {}) {
  const actions: FakeActionRecord[] = [];
  const waits: number[] = [];
  const escapes: string[] = [];

  const page = {
    evaluate: async (fn: (arg: unknown) => unknown, arg?: unknown) => {
      const g = globalThis as unknown as Record<string, unknown>;
      const prevDocument = g.document;
      const prevGetComputedStyle = g.getComputedStyle;
      g.document = {
        querySelectorAll(selector: string) {
          if (selector.includes("[[invalid]]")) {
            throw new Error(`Invalid selector: ${selector}`);
          }
          const list = options.nodes?.[selector];
          return list ? [...list] : [];
        },
      };
      g.getComputedStyle = (node: FakeNode) =>
        node.visible
          ? { display: "block", visibility: "visible", opacity: "1" }
          : { display: "none", visibility: "hidden", opacity: "0" };
      try {
        return await fn(arg);
      } finally {
        if (prevDocument === undefined) delete g.document;
        else g.document = prevDocument;
        if (prevGetComputedStyle === undefined) delete g.getComputedStyle;
        else g.getComputedStyle = prevGetComputedStyle;
      }
    },
    locator(selector: string) {
      return {
        nth(index: number) {
          return {
            click: async (opts?: { timeout?: number }) => {
              actions.push({ kind: "click", selector, index, timeout: opts?.timeout });
              options.onAction?.("click", selector, index);
              if (options.actionThrows?.("click", selector, index)) {
                throw new Error("click failed");
              }
            },
            hover: async (opts?: { timeout?: number }) => {
              actions.push({ kind: "hover", selector, index, timeout: opts?.timeout });
              options.onAction?.("hover", selector, index);
              if (options.actionThrows?.("hover", selector, index)) {
                throw new Error("hover failed");
              }
            },
          };
        },
      };
    },
    waitForTimeout: async (ms: number) => {
      waits.push(ms);
      options.onWait?.(waits.length);
    },
    keyboard: {
      press: async (key: string) => {
        escapes.push(key);
        if (options.escapeThrows) throw new Error("escape failed");
      },
    },
  } as unknown as ControlPage;

  return { page, actions, waits, escapes };
}

function modelRecipe(): ControlRecipe {
  return {
    verify: { kind: "text", target: { selector: ".trigger" }, labels: ["Sonnet 5.6"] },
    actions: [
      { kind: "click", target: { selector: ".trigger" } },
      { kind: "choose", target: { selector: ".option" }, labels: ["Sonnet 5.6"] },
    ],
  };
}

function thinkingRecipe(): ControlRecipe {
  return {
    verify: { kind: "text", target: { selector: ".thinking-trigger" }, labels: ["High"] },
    actions: [
      { kind: "hover", target: { selector: ".thinking-trigger" } },
      { kind: "choose", target: { selector: ".thinking-option" }, labels: ["High"] },
    ],
  };
}

test("engine case 1: initial verification already matches every control, zero actions", async () => {
  const trigger = fakeNode({ text: "Sonnet 5.6" });
  const toggle = fakeNode({ text: "Think", attrs: { "aria-pressed": "true" } });
  const { page, actions } = createFakePage({
    nodes: { ".trigger": [trigger], ".toggle": [toggle] },
  });
  const plan: ResolvedControlSelection = {
    controls: [
      { control: "model", recipe: modelRecipe() },
      {
        control: "thinking",
        recipe: {
          verify: {
            kind: "attr",
            target: { selector: ".toggle", labels: ["Think"] },
            attr: "aria-pressed",
            equals: "true",
          },
          actions: [{ kind: "click", target: { selector: ".toggle" } }],
        },
      },
    ],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.deepEqual(result, { ok: true, applied: ["model", "thinking"] });
  assert.deepEqual(actions, []);
});

test("engine case 2: click+choose and hover+choose run in order, verification polls", async () => {
  const trigger = fakeNode({ text: "Haiku 5.5" });
  const thinkingTrigger = fakeNode({ text: "Low" });
  let modelPending = false;
  let modelWaits = 0;
  let thinkingPending = false;
  let thinkingWaits = 0;
  const { page, actions, escapes } = createFakePage({
    nodes: {
      ".trigger": [trigger],
      ".option": [fakeNode({ text: "Sonnet 5" }), fakeNode({ text: "Sonnet 5.6" })],
      ".thinking-trigger": [thinkingTrigger],
      ".thinking-option": [fakeNode({ text: "Low" }), fakeNode({ text: "High" })],
    },
    onAction: (kind, selector, index) => {
      if (kind === "click" && selector === ".option" && index === 1) modelPending = true;
      if (kind === "click" && selector === ".thinking-option" && index === 1) {
        thinkingPending = true;
      }
    },
    onWait: () => {
      if (modelPending) {
        modelWaits += 1;
        if (modelWaits >= 2) {
          setNodeText(trigger, "Sonnet 5.6");
          modelPending = false;
        }
      }
      if (thinkingPending) {
        thinkingWaits += 1;
        if (thinkingWaits >= 1) {
          setNodeText(thinkingTrigger, "High");
          thinkingPending = false;
        }
      }
    },
  });
  const plan: ResolvedControlSelection = {
    controls: [
      { control: "model", recipe: modelRecipe() },
      { control: "thinking", recipe: thinkingRecipe() },
    ],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.deepEqual(result, { ok: true, applied: ["model", "thinking"] });
  assert.deepEqual(actions, [
    { kind: "click", selector: ".trigger", index: 0, timeout: 3000 },
    { kind: "click", selector: ".option", index: 1, timeout: 3000 },
    { kind: "hover", selector: ".thinking-trigger", index: 0, timeout: 3000 },
    { kind: "click", selector: ".thinking-option", index: 1, timeout: 3000 },
  ]);
  assert.ok(escapes.length >= 2, "Escape pressed after each action sequence");
});

test("engine case 3: missing trigger after bounded wait -> not_found, Escape, no option action", async () => {
  const { page, actions, waits, escapes } = createFakePage({
    nodes: { ".option": [fakeNode({ text: "Sonnet 5.6" })] },
  });
  const plan: ResolvedControlSelection = {
    controls: [{ control: "model", recipe: modelRecipe() }],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "not_found");
    assert.equal(result.control, "model");
    assert.ok(result.detail.length > 0);
  }
  assert.deepEqual(escapes, ["Escape"]);
  assert.deepEqual(actions, []);
  assert.ok(waits.length >= 1 && waits.length <= 25, `bounded waits: ${waits.length}`);
  assert.ok(waits.every((ms) => ms === 100));
});

test("engine case 4: multiple visible trigger matches -> ambiguous immediately, no click", async () => {
  const first = fakeNode({ text: "Haiku 5.5" });
  const second = fakeNode({ text: "Haiku 5.5" });
  const { page, actions, waits, escapes } = createFakePage({
    nodes: {
      ".trigger": [first, second],
      ".option": [fakeNode({ text: "Sonnet 5.6" })],
    },
  });
  const plan: ResolvedControlSelection = {
    controls: [{ control: "model", recipe: modelRecipe() }],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "ambiguous");
    assert.equal(result.control, "model");
  }
  assert.deepEqual(actions, []);
  assert.deepEqual(waits, []);
  assert.deepEqual(escapes, ["Escape"]);
});

test("engine case 5a: missing option after opening -> not_found, Escape", async () => {
  const trigger = fakeNode({ text: "Haiku 5.5" });
  const { page, actions, escapes } = createFakePage({
    nodes: {
      ".trigger": [trigger],
      ".option": [fakeNode({ text: "Haiku 5.5" })],
    },
  });
  const plan: ResolvedControlSelection = {
    controls: [{ control: "model", recipe: modelRecipe() }],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "not_found");
    assert.equal(result.control, "model");
  }
  assert.deepEqual(actions, [{ kind: "click", selector: ".trigger", index: 0, timeout: 3000 }]);
  assert.deepEqual(escapes, ["Escape"]);
});

test("engine case 5b: multiple matching options -> ambiguous, Escape", async () => {
  const trigger = fakeNode({ text: "Haiku 5.5" });
  const { page, actions, escapes } = createFakePage({
    nodes: {
      ".trigger": [trigger],
      ".option": [fakeNode({ text: "Sonnet 5.6" }), fakeNode({ text: "Sonnet 5.6" })],
    },
  });
  const plan: ResolvedControlSelection = {
    controls: [{ control: "model", recipe: modelRecipe() }],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "ambiguous");
    assert.equal(result.control, "model");
  }
  assert.deepEqual(actions, [{ kind: "click", selector: ".trigger", index: 0, timeout: 3000 }]);
  assert.deepEqual(escapes, ["Escape"]);
});

test("engine case 6: verification never matches -> verification_failed, following control not attempted", async () => {
  const trigger = fakeNode({ text: "Haiku 5.5" });
  const thinkingTrigger = fakeNode({ text: "Low" });
  const { page, actions, escapes } = createFakePage({
    nodes: {
      ".trigger": [trigger],
      ".option": [fakeNode({ text: "Sonnet 5.6" })],
      ".thinking-trigger": [thinkingTrigger],
      ".thinking-option": [fakeNode({ text: "High" })],
    },
  });
  const plan: ResolvedControlSelection = {
    controls: [
      { control: "model", recipe: modelRecipe() },
      { control: "thinking", recipe: thinkingRecipe() },
    ],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "verification_failed");
    assert.equal(result.control, "model");
  }
  assert.deepEqual(escapes, ["Escape"]);
  assert.ok(
    actions.every((a) => a.selector !== ".thinking-trigger" && a.selector !== ".thinking-option"),
    "thinking control must not be attempted",
  );
});

test("engine case 7: invalid CSS selector -> invalid_recipe, not thrown", async () => {
  const { page, actions } = createFakePage({ nodes: {} });
  const plan: ResolvedControlSelection = {
    controls: [
      {
        control: "model",
        recipe: {
          verify: {
            kind: "text",
            target: { selector: "[[invalid]]" },
            labels: ["Sonnet 5.6"],
          },
          actions: [{ kind: "click", target: { selector: "[[invalid]]" } }],
        },
      },
    ],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "invalid_recipe");
    assert.equal(result.control, "model");
    assert.ok(result.detail.length > 0);
  }
  assert.deepEqual(actions, []);
});

test("engine case 8: later control resets earlier trigger -> final re-verification fails", async () => {
  const trigger = fakeNode({ text: "Haiku 5.5" });
  const thinkingTrigger = fakeNode({ text: "Low" });
  const { page } = createFakePage({
    nodes: {
      ".trigger": [trigger],
      ".option": [fakeNode({ text: "Sonnet 5.6" })],
      ".thinking-trigger": [thinkingTrigger],
      ".thinking-option": [fakeNode({ text: "Low" }), fakeNode({ text: "High" })],
    },
    onAction: (kind, selector, index) => {
      if (kind === "click" && selector === ".option" && index === 0) {
        setNodeText(trigger, "Sonnet 5.6");
      }
      if (kind === "click" && selector === ".thinking-option" && index === 1) {
        setNodeText(thinkingTrigger, "High");
        setNodeText(trigger, "Haiku 5.5");
      }
    },
  });
  const plan: ResolvedControlSelection = {
    controls: [
      { control: "model", recipe: modelRecipe() },
      { control: "thinking", recipe: thinkingRecipe() },
    ],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "verification_failed");
    assert.equal(result.control, "model");
  }
});

test("engine case 9: Escape failure does not replace the primary failure", async () => {
  const { page, escapes } = createFakePage({
    nodes: { ".option": [fakeNode({ text: "Sonnet 5.6" })] },
    escapeThrows: true,
  });
  const plan: ResolvedControlSelection = {
    controls: [{ control: "model", recipe: modelRecipe() }],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "not_found");
    assert.equal(result.control, "model");
  }
  assert.deepEqual(escapes, ["Escape"]);
});

test("engine: locator page errors map to failed and Escape still pressed", async () => {
  const trigger = fakeNode({ text: "Haiku 5.5" });
  const { page, escapes } = createFakePage({
    nodes: {
      ".trigger": [trigger],
      ".option": [fakeNode({ text: "Sonnet 5.6" })],
    },
    actionThrows: (kind, selector) => kind === "click" && selector === ".trigger",
  });
  const plan: ResolvedControlSelection = {
    controls: [{ control: "model", recipe: modelRecipe() }],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.reason, "failed");
    assert.equal(result.control, "model");
  }
  assert.deepEqual(escapes, ["Escape"]);
});

test("engine: verification token matching rejects Sonnet 5 inside Sonnet 5.6", async () => {
  const trigger = fakeNode({ text: "Sonnet 5.6" });
  const { page, actions } = createFakePage({
    nodes: { ".trigger": [trigger] },
    onAction: (kind, selector) => {
      if (kind === "click" && selector === ".trigger") setNodeText(trigger, "Sonnet 5");
    },
  });
  const plan: ResolvedControlSelection = {
    controls: [
      {
        control: "model",
        recipe: {
          verify: { kind: "text", target: { selector: ".trigger" }, labels: ["Sonnet 5"] },
          actions: [{ kind: "click", target: { selector: ".trigger" } }],
        },
      },
    ],
  };

  const result = await applyControlsOnPage(page, plan);
  assert.deepEqual(result, { ok: true, applied: ["model"] });
  assert.deepEqual(actions, [{ kind: "click", selector: ".trigger", index: 0, timeout: 3000 }]);
});

test("engine case 10: generated script runs through fake page and hides raw model ids", async () => {
  const validated = validateControlSelection("claude", { model: "sonnet-5.6", thinking: "high" });
  assert.equal(validated.ok, true);
  if (!validated.ok || !validated.selection) return;

  const script = buildApplyControlsScript(validated.selection);
  assert.ok(script.startsWith("/* POLYMIND_CONTROLS */"));
  assert.match(script, /Sonnet 5\.6/);
  assert.match(script, /High/);
  assert.equal(script.includes("sonnet-5.6"), false);
  assert.equal(script.includes("qwen3.8-max"), false);
  assert.equal(script.includes("__name"), false);
  assert.equal(script.includes("prompt"), false);
  assert.throws(() => buildApplyControlsScript({ controls: [] }));

  const triggerSelector = '[data-testid="model-selector-dropdown"]';
  const menuSelector = '[role="menuitemradio"], [role="menuitem"], [role="option"]';
  const trigger = fakeNode({ text: "Haiku 5.5" });
  const menuNodes = [
    fakeNode({ text: "More models" }),
    fakeNode({ text: "Effort" }),
    fakeNode({ text: "Sonnet 5.6" }),
    fakeNode({ text: "High" }),
  ];
  const { page } = createFakePage({
    nodes: {
      [triggerSelector]: [trigger],
      [menuSelector]: menuNodes,
    },
    onAction: (kind, selector, index) => {
      if (kind !== "click") return;
      if (selector === menuSelector && index === 2) setNodeText(trigger, "Sonnet 5.6");
      if (kind === "click" && selector === menuSelector && index === 3) {
        setNodeText(trigger, "Sonnet 5.6 High");
      }
    },
  });

  const AsyncFunction = Object.getPrototypeOf(async function () {})!.constructor as new (
    ...args: string[]
  ) => (page: ControlPage) => Promise<unknown>;
  const run = new AsyncFunction("page", script);
  const result = await run(page);
  assert.deepEqual(result, { ok: true, applied: ["model", "thinking"] });
});
