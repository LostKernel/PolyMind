import { CHATBOTS, type ChatbotId } from "./chatbots.js";

export type { ChatbotId } from "./chatbots.js";

export const THINKING_LEVELS = ["off", "low", "medium", "high"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];
export const CONTROL_STATUSES = ["live", "research", "unsupported"] as const;
export type ControlStatus = (typeof CONTROL_STATUSES)[number];
export type ControlKind = "model" | "thinking";

export interface ThinkingCapability {
  status: ControlStatus;
  levels: ThinkingLevel[];
  note?: string;
}
export interface ModelOption {
  id: string;
  label: string;
  thinking: ThinkingCapability;
}
export interface ModelCapability {
  status: ControlStatus;
  options: ModelOption[];
  note?: string;
}
export interface ControlMetadata {
  model: ModelCapability;
  thinking: ThinkingCapability;
}
export interface ControlSelection {
  model?: string;
  thinking?: ThinkingLevel;
}
export interface ControlTarget {
  selector: string;
  labels?: string[];
  textMatch?: "exact" | "token";
}
export type ControlAction =
  | { kind: "click" | "hover"; target: ControlTarget }
  | { kind: "choose"; target: ControlTarget; labels: string[] };
export type ControlVerification =
  | { kind: "text"; target: ControlTarget; labels: string[] }
  | { kind: "attr"; target: ControlTarget; attr: string; equals: string };
export interface ControlRecipe {
  verify: ControlVerification;
  actions: ControlAction[];
}
export interface ResolvedControlSelection {
  controls: Array<{ control: ControlKind; recipe: ControlRecipe }>;
}
export type ControlValidation =
  | { ok: true; selection: ResolvedControlSelection | null }
  | { ok: false; message: string; hint: string };

interface ThinkingSpec {
  status: ControlStatus;
  levels: ThinkingLevel[];
  note?: string;
  recipes: Partial<Record<ThinkingLevel, ControlRecipe>>;
}

interface ModelOptionSpec {
  id: string;
  label: string;
  recipe: ControlRecipe;
  thinkingOverride?: ThinkingSpec;
}

interface ModelCapabilitySpec {
  status: ControlStatus;
  options: ModelOptionSpec[];
  note?: string;
}

interface CatalogEntry {
  model: ModelCapabilitySpec;
  thinking: ThinkingSpec;
}

const VALIDATION_HINT =
  "Call list_chatbots to inspect advertised model and thinking controls, choose an advertised value, or omit the setting and retry.";

const MENU = '[role="menuitemradio"], [role="menuitem"], [role="option"]';
const MENU_OR_CHECK =
  '[role="menuitemcheckbox"], [role="menuitemradio"], [role="menuitem"], [role="option"]';

function click(target: ControlTarget): ControlAction {
  return { kind: "click", target };
}

function choose(selector: string, labels: string[]): ControlAction {
  return { kind: "choose", target: { selector }, labels };
}

function textVerify(target: ControlTarget, labels: string[]): ControlVerification {
  return { kind: "text", target, labels };
}

function emptyThinking(status: ControlStatus, note?: string): ThinkingSpec {
  return {
    status,
    levels: [],
    ...(note !== undefined ? { note } : {}),
    recipes: {},
  };
}

const RESEARCH_MODEL_NOTE = "Controls were not live-calibrated; no options are advertised.";
const RESEARCH_THINKING_NOTE =
  "Controls were not live-calibrated; no thinking levels are advertised.";

function researchEntry(): CatalogEntry {
  return {
    model: { status: "research", options: [], note: RESEARCH_MODEL_NOTE },
    thinking: emptyThinking("research", RESEARCH_THINKING_NOTE),
  };
}

// Claude
const claudeTrigger: ControlTarget = { selector: '[data-testid="model-selector-dropdown"]' };

function claudeModelRecipe(label: string, viaMoreModels: boolean): ControlRecipe {
  return {
    actions: viaMoreModels
      ? [
          click(claudeTrigger),
          { kind: "click", target: { selector: MENU, labels: ["More models"], textMatch: "token" } },
          choose(MENU, [label]),
        ]
      : [click(claudeTrigger), choose(MENU, [label])],
    verify: textVerify(claudeTrigger, [label]),
  };
}

const claudeThinkingRecipes: Partial<Record<ThinkingLevel, ControlRecipe>> = {
  low: {
    actions: [
      click(claudeTrigger),
      { kind: "click", target: { selector: MENU, labels: ["Effort"], textMatch: "token" } },
      choose(MENU, ["Low"]),
    ],
    verify: textVerify(claudeTrigger, ["Low"]),
  },
  medium: {
    actions: [
      click(claudeTrigger),
      { kind: "click", target: { selector: MENU, labels: ["Effort"], textMatch: "token" } },
      choose(MENU, ["Medium Recommended"]),
    ],
    verify: textVerify(claudeTrigger, ["Medium", "Medium Recommended"]),
  },
  high: {
    actions: [
      click(claudeTrigger),
      { kind: "click", target: { selector: MENU, labels: ["Effort"], textMatch: "token" } },
      choose(MENU, ["High"]),
    ],
    verify: textVerify(claudeTrigger, ["High"]),
  },
};

const claudeThinkingNote =
  "Observed via the Effort menu on Sonnet 5.6 (no off level); other listed models have research per-model thinking.";
const claudeResearchThinking: ThinkingSpec = {
  status: "research",
  levels: ["low", "medium", "high"],
  note: "Research per-model thinking for this model; Effort was observed on Sonnet 5.6 with no off level.",
  recipes: claudeThinkingRecipes,
};
const claudeThinking: ThinkingSpec = {
  status: "live",
  levels: ["low", "medium", "high"],
  note: claudeThinkingNote,
  recipes: claudeThinkingRecipes,
};

// ChatGPT
const chatgptThinkTarget: ControlTarget = { selector: "button", labels: ["Think"] };
function chatgptThinkingRecipe(equals: string): ControlRecipe {
  return {
    actions: [click(chatgptThinkTarget)],
    verify: { kind: "attr", target: chatgptThinkTarget, attr: "aria-pressed", equals },
  };
}

// Gemini
const geminiTrigger: ControlTarget = { selector: '[aria-label^="Open mode picker"]' };
function menuModelRecipe(
  trigger: ControlTarget,
  label: string,
  chooseSelector: string = MENU,
  verifyTarget: ControlTarget = trigger,
): ControlRecipe {
  return {
    actions: [click(trigger), choose(chooseSelector, [label])],
    verify: textVerify(verifyTarget, [label]),
  };
}

// Qwen
const qwenModelTrigger: ControlTarget = {
  selector: "button",
  labels: ["Qwen3.7-Plus", "Qwen3.8-Max"],
};
const qwenThinkingTrigger: ControlTarget = {
  selector: "button",
  labels: ["Auto", "Thinking", "Fast"],
};
function qwenThinkingRecipe(label: string): ControlRecipe {
  return {
    actions: [click(qwenThinkingTrigger), choose(MENU, [label])],
    verify: textVerify(qwenThinkingTrigger, [label]),
  };
}

// Z.ai
const zaiTrigger: ControlTarget = { selector: "button", labels: ["Select a model"] };
function zaiModelRecipe(label: string): ControlRecipe {
  return {
    actions: [click(zaiTrigger), choose(MENU, [label])],
    verify: textVerify({ ...zaiTrigger, textMatch: "token" }, [label]),
  };
}

// Grok
const grokTrigger: ControlTarget = { selector: '[aria-label^="Model:"]' };

// AI Studio
const aistudioModelTrigger: ControlTarget = {
  selector: "button",
  labels: ["Gemini 3.8 Flash"],
  textMatch: "token",
};
const aistudioThinkingTrigger: ControlTarget = {
  selector: '[role="combobox"]',
  labels: ["Thinking Level"],
  textMatch: "token",
};
function aistudioThinkingRecipe(label: string): ControlRecipe {
  return {
    actions: [click(aistudioThinkingTrigger), choose(MENU, [label])],
    verify: textVerify(aistudioThinkingTrigger, [label]),
  };
}

const CATALOG: Record<ChatbotId, CatalogEntry> = {
  claude: {
    model: {
      status: "live",
      options: [
        { id: "sonnet-5.6", label: "Sonnet 5.6", recipe: claudeModelRecipe("Sonnet 5.6", false) },
        {
          id: "haiku-5.5",
          label: "Haiku 5.5",
          recipe: claudeModelRecipe("Haiku 5.5", true),
          thinkingOverride: claudeResearchThinking,
        },
        {
          id: "sonnet-5.5",
          label: "Sonnet 5.5",
          recipe: claudeModelRecipe("Sonnet 5.5", true),
          thinkingOverride: claudeResearchThinking,
        },
        {
          id: "sonnet-5",
          label: "Sonnet 5",
          recipe: claudeModelRecipe("Sonnet 5", true),
          thinkingOverride: claudeResearchThinking,
        },
      ],
      note: "Thinking was observed via the Effort menu on Sonnet 5.6 (no off level); other listed models are research per-model.",
    },
    thinking: claudeThinking,
  },
  chatgpt: {
    model: { status: "research", options: [], note: "No model options are advertised." },
    thinking: {
      status: "live",
      levels: ["off", "high"],
      note: "Think is a binary toggle with no low/medium levels; high enables thinking and off disables it.",
      recipes: {
        off: chatgptThinkingRecipe("false"),
        high: chatgptThinkingRecipe("true"),
      },
    },
  },
  gemini: {
    model: {
      status: "live",
      options: [
        { id: "auto", label: "Auto", recipe: menuModelRecipe(geminiTrigger, "Auto") },
        {
          id: "helium",
          label: "Everyday help (Helium)",
          recipe: menuModelRecipe(geminiTrigger, "Everyday help (Helium)"),
        },
        {
          id: "neon",
          label: "Deeper analysis (Neon)",
          recipe: menuModelRecipe(geminiTrigger, "Deeper analysis (Neon)"),
        },
        {
          id: "carbon",
          label: "Code and complex work (Carbon)",
          recipe: menuModelRecipe(geminiTrigger, "Code and complex work (Carbon)"),
        },
      ],
    },
    thinking: emptyThinking("unsupported", "No separate thinking control is exposed."),
  },
  qwen: {
    model: {
      status: "research",
      options: [
        {
          id: "qwen3.7-plus",
          label: "Qwen3.7-Plus",
          recipe: menuModelRecipe(qwenModelTrigger, "Qwen3.7-Plus"),
        },
        {
          id: "qwen3.8-max",
          label: "Qwen3.8-Max",
          recipe: menuModelRecipe(qwenModelTrigger, "Qwen3.8-Max"),
        },
      ],
      note: "Model list is research.",
    },
    thinking: {
      status: "live",
      levels: ["off", "high"],
      note: "Auto is left by omitting thinking; Fast maps to off and Thinking maps to high.",
      recipes: {
        off: qwenThinkingRecipe("Fast"),
        high: qwenThinkingRecipe("Thinking"),
      },
    },
  },
  zai: {
    model: {
      status: "live",
      options: [
        { id: "glm-5.4", label: "GLM-5.4", recipe: zaiModelRecipe("GLM-5.4") },
        { id: "glm-5.3-flash", label: "GLM-5.3-Flash", recipe: zaiModelRecipe("GLM-5.3-Flash") },
        { id: "glm-5.3", label: "GLM-5.3", recipe: zaiModelRecipe("GLM-5.3") },
      ],
    },
    thinking: emptyThinking(
      "research",
      "Effort was observed but its levels and mapping are uncalibrated.",
    ),
  },
  deepseek: researchEntry(),
  kimi: researchEntry(),
  kimiai: researchEntry(),
  grok: {
    model: {
      status: "live",
      options: [
        { id: "fast", label: "Fast", recipe: menuModelRecipe(grokTrigger, "Fast", MENU_OR_CHECK) },
        { id: "build", label: "Build", recipe: menuModelRecipe(grokTrigger, "Build", MENU_OR_CHECK) },
        { id: "auto", label: "Auto", recipe: menuModelRecipe(grokTrigger, "Auto", MENU_OR_CHECK) },
        { id: "expert", label: "Expert", recipe: menuModelRecipe(grokTrigger, "Expert", MENU_OR_CHECK) },
        { id: "heavy", label: "Heavy", recipe: menuModelRecipe(grokTrigger, "Heavy", MENU_OR_CHECK) },
      ],
    },
    thinking: emptyThinking("unsupported", "No separate thinking control is exposed."),
  },
  perplexity: researchEntry(),
  mistral: researchEntry(),
  copilot: researchEntry(),
  aistudio: {
    model: {
      status: "research",
      options: [
        {
          id: "gemini-3.8-flash",
          label: "Gemini 3.8 Flash",
          recipe: menuModelRecipe(aistudioModelTrigger, "Gemini 3.8 Flash"),
        },
      ],
      note: "Only the observed current model id is advertised.",
    },
    thinking: {
      status: "live",
      levels: ["low", "medium", "high"],
      note: "Thinking Level is live; no off level is advertised.",
      recipes: {
        low: aistudioThinkingRecipe("Low"),
        medium: aistudioThinkingRecipe("Medium"),
        high: aistudioThinkingRecipe("High"),
      },
    },
  },
  suno: researchEntry(),
};

function projectThinking(spec: ThinkingSpec): ThinkingCapability {
  return {
    status: spec.status,
    levels: [...spec.levels],
    ...(spec.note !== undefined ? { note: spec.note } : {}),
  };
}

export function getControlMetadata(chatbot: ChatbotId): ControlMetadata {
  const entry = CATALOG[chatbot];
  return {
    model: {
      status: entry.model.status,
      options: entry.model.options.map((option) => ({
        id: option.id,
        label: option.label,
        thinking: projectThinking(option.thinkingOverride ?? entry.thinking),
      })),
      ...(entry.model.note !== undefined ? { note: entry.model.note } : {}),
    },
    thinking: projectThinking(entry.thinking),
  };
}

function fail(message: string): ControlValidation {
  return { ok: false, message, hint: VALIDATION_HINT };
}

export function validateControlSelection(
  chatbot: ChatbotId,
  selection?: ControlSelection,
): ControlValidation {
  if (!selection || (selection.model === undefined && selection.thinking === undefined)) {
    return { ok: true, selection: null };
  }

  const entry = CATALOG[chatbot];
  const name = CHATBOTS[chatbot].name;
  const controls: ResolvedControlSelection["controls"] = [];

  let model: ModelOptionSpec | undefined;
  if (selection.model !== undefined) {
    if (entry.model.status === "unsupported" || entry.model.options.length === 0) {
      return fail(`${name} does not advertise any model options; omit model and retry.`);
    }
    const found = entry.model.options.find((option) => option.id === selection.model);
    if (!found) {
      return fail(
        `Unknown model for ${name}. Advertised model ids: ${entry.model.options.map((option) => option.id).join(", ")}.`,
      );
    }
    if (!found.recipe) {
      return fail(
        `${name} model ${found.id} is advertised but has no internal recipe; omit model and retry.`,
      );
    }
    model = found;
    controls.push({ control: "model", recipe: found.recipe });
  }

  if (selection.thinking !== undefined) {
    const spec = model?.thinkingOverride ?? entry.thinking;
    const prefix = `${name}${model ? ` model ${model.id}` : ""}`;
    if (spec.status === "unsupported") {
      return fail(`${prefix} does not expose a supported thinking control.`);
    }
    if (spec.levels.length === 0) {
      return fail(`${prefix} does not advertise any thinking levels; omit thinking and retry.`);
    }
    if (!spec.levels.includes(selection.thinking)) {
      return fail(
        `${prefix} does not advertise thinking level "${selection.thinking}". Advertised levels: ${spec.levels.join(", ")}.`,
      );
    }
    const recipe = spec.recipes[selection.thinking];
    if (!recipe) {
      return fail(
        `${prefix} thinking level "${selection.thinking}" is advertised but has no internal recipe; omit thinking and retry.`,
      );
    }
    controls.push({ control: "thinking", recipe });
  }

  return { ok: true, selection: controls.length > 0 ? { controls } : null };
}

export type ApplyControlsFailureReason =
  | "not_found"
  | "ambiguous"
  | "verification_failed"
  | "invalid_recipe"
  | "failed";

export type ApplyControlsResult =
  | { ok: true; applied: ControlKind[] }
  | { ok: false; reason: ApplyControlsFailureReason; control: ControlKind; detail: string };

export interface ControlPage {
  evaluate<T>(callback: (arg: any) => T | Promise<T>, arg?: unknown): Promise<T>;
  locator(selector: string): {
    nth(index: number): {
      click(options?: { timeout?: number }): Promise<void>;
      hover(options?: { timeout?: number }): Promise<void>;
    };
  };
  waitForTimeout(ms: number): Promise<void>;
  keyboard?: { press(key: string): Promise<void> };
}

export async function applyControlsOnPage(
  page: ControlPage,
  plan: ResolvedControlSelection,
): Promise<ApplyControlsResult> {
  const MAX_ATTEMPTS = 25;
  const POLL_MS = 100;
  const ACTION_TIMEOUT_MS = 3000;

  type ScanArg = {
    selector: string;
    labels: string[] | null;
    textMatch: string;
    attr: string | null;
  };
  type ScanMatch = { index: number; texts: string[]; attrValue: string | null };
  type ScanResult = { invalid: boolean; matches: ScanMatch[] };
  type VerifyStatus = "match" | "mismatch" | "invalid";
  type ResolveResult =
    | { ok: true; index: number }
    | { ok: false; reason: ApplyControlsFailureReason; detail: string };

  function normalize(value: unknown): string {
    return String(value ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function tokenContains(haystack: string, needle: string): boolean {
    const normalizedNeedle = normalize(needle);
    if (!normalizedNeedle) return false;
    return ` ${normalize(haystack)} `.includes(` ${normalizedNeedle} `);
  }

  function failure(
    reason: ApplyControlsFailureReason,
    control: ControlKind,
    detail: string,
  ): ApplyControlsResult {
    return { ok: false, reason, control, detail };
  }

  function errorDetail(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error ?? "");
    return message.length > 0 ? message : "page error";
  }

  async function scan(target: ControlTarget, attr?: string): Promise<ScanResult> {
    const arg: ScanArg = {
      selector: target.selector,
      labels: target.labels ?? null,
      textMatch: target.textMatch ?? "exact",
      attr: attr ?? null,
    };
    const result = await page.evaluate((scanArg: ScanArg): ScanResult => {
      const doc = (globalThis as any).document;
      const getStyle = (globalThis as any).getComputedStyle;
      function normalizeText(value: unknown): string {
        return String(value ?? "")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
      }
      function containsToken(haystack: string, needle: string): boolean {
        const normalizedNeedle = normalizeText(needle);
        if (!normalizedNeedle) return false;
        return ` ${normalizeText(haystack)} `.includes(` ${normalizedNeedle} `);
      }
      function isVisible(el: any): boolean {
        try {
          const rect = el.getBoundingClientRect();
          if (!rect || rect.width <= 0 || rect.height <= 0) return false;
          const style = getStyle(el);
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            style.opacity !== "0"
          );
        } catch {
          return false;
        }
      }
      let nodes: any[];
      try {
        nodes = Array.from(doc.querySelectorAll(scanArg.selector));
      } catch {
        return { invalid: true, matches: [] };
      }
      const matches: ScanMatch[] = [];
      for (let index = 0; index < nodes.length; index += 1) {
        const el = nodes[index];
        if (!isVisible(el)) continue;
        const texts: string[] = [];
        function pushText(value: unknown): void {
          const normalized = normalizeText(value);
          if (normalized) texts.push(normalized);
        }
        pushText(el.innerText || el.textContent || "");
        let ariaLabel: unknown = null;
        let title: unknown = null;
        try {
          ariaLabel =
            typeof el.getAttribute === "function" ? el.getAttribute("aria-label") : null;
        } catch {
          ariaLabel = null;
        }
        if (ariaLabel == null) {
          try {
            ariaLabel = el.ariaLabel ?? null;
          } catch {
            ariaLabel = null;
          }
        }
        pushText(ariaLabel);
        try {
          title = typeof el.getAttribute === "function" ? el.getAttribute("title") : null;
        } catch {
          title = null;
        }
        if (title == null) {
          try {
            title = el.title ?? null;
          } catch {
            title = null;
          }
        }
        pushText(title);
        if (scanArg.labels && scanArg.labels.length > 0) {
          const labels = scanArg.labels;
          const labelMatches = labels.some((label) =>
            scanArg.textMatch === "token"
              ? texts.some((text) => containsToken(text, label))
              : texts.some((text) => text === normalizeText(label)),
          );
          if (!labelMatches) continue;
        }
        let attrValue: string | null = null;
        if (scanArg.attr) {
          try {
            const raw =
              typeof el.getAttribute === "function" ? el.getAttribute(scanArg.attr) : null;
            attrValue = raw == null ? null : String(raw);
          } catch {
            attrValue = null;
          }
        }
        matches.push({ index, texts, attrValue });
      }
      return { invalid: false, matches };
    }, arg);
    return result;
  }

  async function verifyOnce(verification: ControlVerification): Promise<VerifyStatus> {
    const attr = verification.kind === "attr" ? verification.attr : undefined;
    const scanned = await scan(verification.target, attr);
    if (scanned.invalid) return "invalid";
    const satisfying = scanned.matches.filter((match) => {
      if (verification.kind === "attr") return match.attrValue === verification.equals;
      return verification.labels.some((label) =>
        match.texts.some((text) => tokenContains(text, label)),
      );
    });
    return satisfying.length === 1 ? "match" : "mismatch";
  }

  async function pollVerify(verification: ControlVerification): Promise<VerifyStatus> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const status = await verifyOnce(verification);
      if (status !== "mismatch") return status;
      if (attempt < MAX_ATTEMPTS - 1) await page.waitForTimeout(POLL_MS);
    }
    return "mismatch";
  }

  async function resolveTarget(target: ControlTarget): Promise<ResolveResult> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const scanned = await scan(target);
      if (scanned.invalid) {
        return {
          ok: false,
          reason: "invalid_recipe",
          detail: `Invalid selector for target "${target.selector}".`,
        };
      }
      if (scanned.matches.length > 1) {
        return {
          ok: false,
          reason: "ambiguous",
          detail: `Ambiguous target "${target.selector}": ${scanned.matches.length} visible matches.`,
        };
      }
      if (scanned.matches.length === 1) {
        return { ok: true, index: scanned.matches[0]!.index };
      }
      if (attempt < MAX_ATTEMPTS - 1) await page.waitForTimeout(POLL_MS);
    }
    return {
      ok: false,
      reason: "not_found",
      detail: `Target not found: "${target.selector}".`,
    };
  }

  async function resolveChoose(
    target: ControlTarget,
    labels: string[],
  ): Promise<ResolveResult> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const scanned = await scan(target);
      if (scanned.invalid) {
        return {
          ok: false,
          reason: "invalid_recipe",
          detail: `Invalid selector for target "${target.selector}".`,
        };
      }
      const exactMatches = scanned.matches.filter((match) =>
        labels.some((label) =>
          match.texts.some((text) => text === normalize(label)),
        ),
      );
      if (exactMatches.length > 1) {
        return {
          ok: false,
          reason: "ambiguous",
          detail: `Ambiguous option "${target.selector}" for labels "${labels.join('", "')}": ${exactMatches.length} visible matches.`,
        };
      }
      if (exactMatches.length === 1) {
        return { ok: true, index: exactMatches[0]!.index };
      }
      if (attempt < MAX_ATTEMPTS - 1) await page.waitForTimeout(POLL_MS);
    }
    return {
      ok: false,
      reason: "not_found",
      detail: `Option not found for labels "${labels.join('", "')}" at "${target.selector}".`,
    };
  }

  async function pressEscape(): Promise<void> {
    try {
      await page.keyboard?.press("Escape");
    } catch {
      // Best-effort only; never replace the primary result.
    }
  }

  const applied: ControlKind[] = [];

  for (const entry of plan.controls) {
    const control = entry.control;
    const recipe = entry.recipe;

    let initial: VerifyStatus;
    try {
      initial = await verifyOnce(recipe.verify);
    } catch (error) {
      return failure("failed", control, errorDetail(error));
    }
    if (initial === "invalid") {
      return failure(
        "invalid_recipe",
        control,
        `Invalid verification selector "${recipe.verify.target.selector}".`,
      );
    }
    if (initial === "match") {
      applied.push(control);
      continue;
    }

    let actionFailure: { reason: ApplyControlsFailureReason; detail: string } | null = null;
    try {
      for (const action of recipe.actions) {
        if (action.kind === "choose") {
          const resolved = await resolveChoose(action.target, action.labels);
          if (!resolved.ok) {
            actionFailure = { reason: resolved.reason, detail: resolved.detail };
            break;
          }
          await page
            .locator(action.target.selector)
            .nth(resolved.index)
            .click({ timeout: ACTION_TIMEOUT_MS });
        } else {
          const resolved = await resolveTarget(action.target);
          if (!resolved.ok) {
            actionFailure = { reason: resolved.reason, detail: resolved.detail };
            break;
          }
          const located = page.locator(action.target.selector).nth(resolved.index);
          if (action.kind === "click") {
            await located.click({ timeout: ACTION_TIMEOUT_MS });
          } else {
            await located.hover({ timeout: ACTION_TIMEOUT_MS });
          }
        }
      }
    } catch (error) {
      actionFailure = { reason: "failed", detail: errorDetail(error) };
    }

    await pressEscape();
    if (actionFailure) {
      return failure(actionFailure.reason, control, actionFailure.detail);
    }

    let polled: VerifyStatus;
    try {
      polled = await pollVerify(recipe.verify);
    } catch (error) {
      return failure("failed", control, errorDetail(error));
    }
    if (polled === "invalid") {
      return failure(
        "invalid_recipe",
        control,
        `Invalid verification selector "${recipe.verify.target.selector}".`,
      );
    }
    if (polled !== "match") {
      return failure(
        "verification_failed",
        control,
        `Verification failed for ${control} control.`,
      );
    }
    applied.push(control);
  }

  for (const entry of plan.controls) {
    let status: VerifyStatus;
    try {
      status = await verifyOnce(entry.recipe.verify);
    } catch (error) {
      return failure("failed", entry.control, errorDetail(error));
    }
    if (status === "invalid") {
      return failure(
        "invalid_recipe",
        entry.control,
        `Invalid verification selector "${entry.recipe.verify.target.selector}".`,
      );
    }
    if (status !== "match") {
      return failure(
        "verification_failed",
        entry.control,
        `Final verification failed for ${entry.control} control.`,
      );
    }
  }

  return { ok: true, applied };
}

function jsonLiteral(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/`/g, "\\u0060")
    .replace(/\$/g, "\\u0024")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function buildApplyControlsScript(plan: ResolvedControlSelection): string {
  if (!plan || !plan.controls || plan.controls.length === 0) {
    throw new Error("buildApplyControlsScript requires at least one control.");
  }
  // tsx/esbuild may emit `__name(fn, "fn");` keepNames statements inside the
  // serialized source; they are not defined in the target script or page
  // context, so strip those statements to keep the script self-contained.
  const serialized = applyControlsOnPage
    .toString()
    .replace(/__name\([A-Za-z_$][A-Za-z0-9_$]*,"[A-Za-z_$][A-Za-z0-9_$]*"\);?/g, "");
  return `/* POLYMIND_CONTROLS */
const PLAN = ${jsonLiteral(plan)};
const applyControlsOnPage = ${serialized};
return await applyControlsOnPage(page, PLAN);
`;
}
