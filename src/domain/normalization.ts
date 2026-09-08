import type {
  AutomaticRule,
  NormalizationResult,
  RemovedQualifier,
} from "./types.js";

type Suffix = {
  start: number;
  content: string;
  delimiter: RemovedQualifier["delimiter"];
  ambiguous: boolean;
};

type QualifierClassification =
  | {
      kind: "automatic";
      rules: AutomaticRule[];
      retainedContent?: string;
      removedContent?: string;
    }
  | { kind: "mixed" }
  | { kind: "unknown" };

type AutomaticPattern = {
  rules: AutomaticRule[];
  pattern: RegExp;
};

const YEAR = String.raw`\d{4}`;
const ORDINAL = String.raw`\d+(?:st|nd|rd|th)`;
const MASTERING = String.raw`(?:(?:${YEAR}\s+)?(?:digital\s+)?remaster(?:ed)?(?:\s+(?:version|audio|${YEAR}))?|re:masters?)`;

const AUTO_PATTERNS: ReadonlyArray<AutomaticPattern> = [
  {
    rules: ["remaster"],
    pattern: new RegExp(`^${MASTERING}\\s*;\\s*${MASTERING}$`, "iu"),
  },
  {
    rules: ["anniversary", "super_deluxe"],
    pattern: new RegExp(`^(?:${ORDINAL}\\s+)?anniversary(?:\\s*\\/\\s*|\\s+)super\\s+deluxe(?:\\s+(?:edition|version))?$`, "iu"),
  },
  {
    rules: ["anniversary", "deluxe"],
    pattern: new RegExp(`^(?:${ORDINAL}\\s+)?anniversary\\s+deluxe(?:\\s+(?:edition|version))?$`, "iu"),
  },
  {
    rules: ["anniversary", "reissue"],
    pattern: new RegExp(`^(?:${ORDINAL}\\s+)?anniversary\\s+reissue(?:\\s+(?:edition|version))?$`, "iu"),
  },
  {
    rules: ["anniversary", "remaster"],
    pattern: new RegExp(`^(?:${ORDINAL}\\s+)?anniversary\\s+${MASTERING}$`, "iu"),
  },
  {
    rules: ["remaster", "deluxe"],
    pattern: new RegExp(`^${MASTERING}\\s+deluxe\\s+box\\s+set$`, "iu"),
  },
  {
    rules: ["deluxe", "expanded"],
    pattern: /^deluxe\s+expanded(?:\s+(?:edition|version))?$/iu,
  },
  {
    rules: ["remaster", "expanded"],
    pattern: new RegExp(`^${MASTERING}\\s+(?:and|&)\\s+expanded(?:\\s+(?:edition|version))?$`, "iu"),
  },
  { rules: ["super_deluxe"], pattern: new RegExp(`^(?:${YEAR}\\s+)?super\\s+deluxe(?:\\s+(?:edition|version))?$`, "iu") },
  { rules: ["deluxe"], pattern: new RegExp(`^(?:${YEAR}\\s+)?deluxe(?:\\s+(?:edition|version))?$`, "iu") },
  { rules: ["expanded"], pattern: new RegExp(`^(?:${YEAR}\\s+)?expanded(?:\\s+(?:edition|version))?$`, "iu") },
  { rules: ["remaster"], pattern: new RegExp(`^${MASTERING}$`, "iu") },
  { rules: ["anniversary"], pattern: new RegExp(`^(?:${ORDINAL}\\s+)?anniversary(?:\\s+(?:edition|version))?$`, "iu") },
  { rules: ["reissue"], pattern: new RegExp(`^(?:${YEAR}\\s+)?reissue(?:\\s+(?:edition|version))?$`, "iu") },
  { rules: ["collectors_edition"], pattern: /^collector(?:'|\u2019)?s?\s+edition$/iu },
  { rules: ["bonus_track"], pattern: /^bonus\s+tracks?(?:\s+(?:edition|version))?$/iu },
  { rules: ["extended_version"], pattern: /^extended\s+version$/iu },
];

const SUPPORTED_TOKEN = /\b(?:super\s+deluxe|deluxe|expanded|remaster(?:ed)?|re:masters?|anniversary|reissue|collector(?:'|\u2019)?s?|bonus\s+tracks?|extended\s+version)\b/iu;
const MASTERING_FRAGMENT = new RegExp(MASTERING, "iu");

function normalizeQualifier(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

function mentionedRules(value: string): AutomaticRule[] {
  const rules: AutomaticRule[] = [];
  if (/\bsuper\s+deluxe\b/iu.test(value)) rules.push("super_deluxe");
  else if (/\bdeluxe\b/iu.test(value)) rules.push("deluxe");
  if (/\bexpanded\b/iu.test(value)) rules.push("expanded");
  if (/\b(?:remaster(?:ed)?|re:masters?)\b/iu.test(value)) rules.push("remaster");
  if (/\banniversary\b/iu.test(value)) rules.push("anniversary");
  if (/\breissue\b/iu.test(value)) rules.push("reissue");
  if (/\bcollector(?:'|\u2019)?s?\b/iu.test(value)) rules.push("collectors_edition");
  if (/\bbonus\s+tracks?\b/iu.test(value)) rules.push("bonus_track");
  if (/\bextended\s+version\b/iu.test(value)) rules.push("extended_version");
  return rules;
}

function trimFragmentBoundary(value: string, side: "start" | "end"): string {
  return side === "start"
    ? value.replace(/^\s*(?:[,;]|\/|-)\s*/u, "").replace(/^\s+/u, "")
    : value.replace(/\s*(?:[,;]|\/|-)\s*$/u, "").replace(/\s+$/u, "");
}

function removeMasteringFragment(value: string): { retained: string; removed: string } | null {
  const match = MASTERING_FRAGMENT.exec(value);
  if (!match || match.index === undefined) return null;
  const before = value.slice(0, match.index);
  const after = value.slice(match.index + match[0].length);
  if (before.trim() && after.trim()) return null;

  const retained = before.trim()
    ? trimFragmentBoundary(before, "end")
    : trimFragmentBoundary(after, "start");
  return retained.trim() ? { retained, removed: match[0] } : null;
}

function classifyQualifier(
  value: string,
  enabledAutomaticRules: ReadonlySet<AutomaticRule>,
): QualifierClassification {
  const normalized = normalizeQualifier(value);

  for (const candidate of AUTO_PATTERNS) {
    if (!candidate.pattern.test(normalized)) continue;
    return candidate.rules.every((rule) => enabledAutomaticRules.has(rule))
      ? { kind: "automatic", rules: candidate.rules }
      : { kind: "unknown" };
  }

  if (enabledAutomaticRules.has("remaster")) {
    const partial = removeMasteringFragment(value);
    if (partial) {
      return {
        kind: "automatic",
        rules: ["remaster"],
        retainedContent: partial.retained,
        removedContent: partial.removed,
      };
    }
  }

  if (mentionedRules(normalized).some((rule) => enabledAutomaticRules.has(rule))) {
    return { kind: "mixed" };
  }

  return { kind: "unknown" };
}

function parseDelimitedSuffix(value: string): Suffix | null {
  const end = value.search(/\s*$/u);
  const lastIndex = end - 1;
  if (lastIndex < 0) return null;

  const closer = value[lastIndex];
  const opener = closer === ")" ? "(" : closer === "]" ? "[" : null;
  if (!opener) return null;

  let depth = 0;
  let start = -1;
  for (let index = lastIndex; index >= 0; index -= 1) {
    const character = value[index];
    if (character === closer) depth += 1;
    if (character === opener) {
      depth -= 1;
      if (depth === 0) {
        start = index;
        break;
      }
    }
  }

  if (start < 0) return null;
  const content = value.slice(start + 1, lastIndex);
  const ambiguous = /[()[\]]/u.test(content);
  return {
    start,
    content,
    delimiter: closer === ")" ? "parentheses" : "brackets",
    ambiguous,
  };
}

function parseDashSuffix(value: string): Suffix | null {
  const match = /^(.*\S)(\s+-\s+)([^()[\]]+?)\s*$/u.exec(value);
  if (!match) return null;

  return {
    start: match[1].length,
    content: match[3],
    delimiter: "spaced_dash",
    ambiguous: false,
  };
}

function parseTerminalSuffix(value: string): Suffix | null {
  return parseDelimitedSuffix(value) ?? parseDashSuffix(value);
}

function trimRedundantSeparatorWhitespace(value: string): string {
  return value.replace(/\s+$/u, "");
}

function reviewResult(original: string, proposed: string, reason: string): NormalizationResult {
  return {
    original,
    proposed,
    disposition: "review",
    reason,
    removedQualifiers: [],
  };
}

/**
 * Analyzes one Music text field. Only complete terminal blocks are candidates.
 * The function slices the original string and never normalizes retained text.
 */
export function normalizeMusicName(
  original: string,
  enabledAutomaticRules: ReadonlySet<AutomaticRule> = new Set([
    "deluxe",
    "super_deluxe",
    "expanded",
    "remaster",
    "anniversary",
    "reissue",
    "collectors_edition",
    "bonus_track",
    "extended_version",
  ]),
): NormalizationResult {
  let remaining = original;
  const removed: RemovedQualifier[] = [];

  while (true) {
    const suffix = parseTerminalSuffix(remaining);
    if (!suffix) break;

    const classification = classifyQualifier(suffix.content, enabledAutomaticRules);
    if (suffix.ambiguous) {
      if (SUPPORTED_TOKEN.test(suffix.content)) {
        return reviewResult(original, original, "Nested qualifier syntax needs review.");
      }
      break;
    }

    if (classification.kind === "mixed") {
      const proposed = trimRedundantSeparatorWhitespace(remaining.slice(0, suffix.start));
      return reviewResult(
        original,
        proposed.trim() ? proposed : original,
        "A supported cleanup label shares a qualifier with other text.",
      );
    }

    if (classification.kind === "unknown") break;
    removed.unshift({
      original: classification.removedContent ?? suffix.content,
      delimiter: suffix.delimiter,
      rules: classification.rules,
    });
    remaining = classification.retainedContent === undefined
      ? trimRedundantSeparatorWhitespace(remaining.slice(0, suffix.start))
      : suffix.delimiter === "spaced_dash"
        ? `${remaining.slice(0, suffix.start)} - ${classification.retainedContent}`
        : `${remaining.slice(0, suffix.start + 1)}${classification.retainedContent}${remaining.slice(suffix.start + 1 + suffix.content.length)}`;
  }

  if (removed.length === 0) {
    const malformedTerminal = /[(\[][^)\]\n]*\b(?:deluxe|expanded|remaster(?:ed)?|anniversary|reissue|bonus\s+tracks?|collector(?:'|\u2019)?s?)\b[^)\]\n]*$/iu.test(
      original,
    );
    if (malformedTerminal) {
      return reviewResult(original, original, "Unbalanced or unsupported qualifier syntax needs review.");
    }

    return {
      original,
      proposed: original,
      disposition: "unchanged",
      reason: "No supported trailing qualifier found.",
      removedQualifiers: [],
    };
  }

  if (remaining.trim().length === 0) {
    return reviewResult(original, original, "Removing the qualifier would leave an empty name.");
  }

  return {
    original,
    proposed: remaining,
    disposition: "automatic",
    reason: "Supported trailing edition qualifier can be removed.",
    removedQualifiers: removed,
  };
}
