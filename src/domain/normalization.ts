import type {
  AutomaticRule,
  NormalizationResult,
  RemovedQualifier,
  ReviewRule,
} from "./types.js";

type Suffix = {
  start: number;
  content: string;
  delimiter: RemovedQualifier["delimiter"];
  ambiguous: boolean;
};

type QualifierClassification =
  | { kind: "automatic"; rule: AutomaticRule }
  | { kind: "review"; rule: ReviewRule }
  | { kind: "mixed" }
  | { kind: "unknown" };

const AUTO_PATTERNS: ReadonlyArray<[AutomaticRule, RegExp]> = [
  ["super_deluxe", /^super\s+deluxe(?:\s+(?:edition|version))?$/iu],
  ["deluxe", /^deluxe(?:\s+(?:edition|version))?$/iu],
  ["expanded", /^expanded(?:\s+(?:edition|version))?$/iu],
];

const REVIEW_PATTERNS: ReadonlyArray<[ReviewRule, RegExp]> = [
  ["remaster", /^(?:(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?|remaster(?:ed)?\s+edition)$/iu],
  ["anniversary", /^(?:(?:\d+)(?:st|nd|rd|th)\s+)?anniversary(?:\s+(?:edition|version))?$/iu],
  ["reissue", /^(?:\d{4}\s+)?reissue(?:\s+(?:edition|version))?$/iu],
  ["collectors_edition", /^collector(?:'|\u2019)?s?\s+edition$/iu],
  ["bonus_track", /^bonus\s+tracks?(?:\s+(?:edition|version))?$/iu],
];

const AUTO_TOKEN = /\b(?:super\s+deluxe|deluxe|expanded)\b/iu;
const REVIEW_TOKEN = /\b(?:remaster(?:ed)?|anniversary|reissue|collector(?:'|\u2019)?s?|bonus\s+tracks?)\b/iu;

function normalizeQualifier(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

function classifyQualifier(value: string): QualifierClassification {
  const normalized = normalizeQualifier(value);

  for (const [rule, pattern] of AUTO_PATTERNS) {
    if (pattern.test(normalized)) return { kind: "automatic", rule };
  }

  for (const [rule, pattern] of REVIEW_PATTERNS) {
    if (pattern.test(normalized)) return { kind: "review", rule };
  }

  if (AUTO_TOKEN.test(normalized) || REVIEW_TOKEN.test(normalized)) {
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

function ambiguousResult(original: string, reason: string): NormalizationResult {
  return {
    original,
    proposed: original,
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
  ]),
): NormalizationResult {
  let remaining = original;
  const removed: RemovedQualifier[] = [];
  let hasReviewOnlyRule = false;

  while (true) {
    const suffix = parseTerminalSuffix(remaining);
    if (!suffix) break;

    const classification = classifyQualifier(suffix.content);
    if (suffix.ambiguous) {
      if (AUTO_TOKEN.test(suffix.content) || REVIEW_TOKEN.test(suffix.content)) {
        return ambiguousResult(original, "Nested qualifier syntax needs review.");
      }
      break;
    }

    if (classification.kind === "mixed") {
      return ambiguousResult(
        original,
        "A removable or review-only term shares a qualifier with other text.",
      );
    }

    if (classification.kind === "unknown") break;
    if (
      classification.kind === "automatic" &&
      !enabledAutomaticRules.has(classification.rule)
    ) {
      break;
    }

    if (classification.kind === "review") hasReviewOnlyRule = true;
    removed.unshift({
      original: suffix.content,
      delimiter: suffix.delimiter,
      rule: classification.rule,
    });
    remaining = trimRedundantSeparatorWhitespace(remaining.slice(0, suffix.start));
  }

  if (removed.length === 0) {
    const malformedTerminal = /[(\[][^)\]\n]*\b(?:deluxe|expanded|remaster(?:ed)?|anniversary|reissue|bonus\s+tracks?|collector(?:'|\u2019)?s?)\b[^)\]\n]*$/iu.test(
      original,
    );
    if (malformedTerminal) {
      return ambiguousResult(original, "Unbalanced or unsupported qualifier syntax needs review.");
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
    return ambiguousResult(original, "Removing the qualifier would leave an empty name.");
  }

  if (hasReviewOnlyRule) {
    return {
      original,
      proposed: remaining,
      disposition: "review",
      reason: "The trailing qualifier identifies a review-only edition or mastering change.",
      removedQualifiers: removed,
    };
  }

  return {
    original,
    proposed: remaining,
    disposition: "automatic",
    reason: "Supported trailing edition qualifier can be removed.",
    removedQualifiers: removed,
  };
}
