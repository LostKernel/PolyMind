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
