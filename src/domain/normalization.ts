import type {
  AutomaticRule,
  NormalizationResult,
  RemovedQualifier,
} from "./types.js";

type Suffix = {
  start: number;
  content: string;
  delimiter: RemovedQualifier["delimiter"];
  /** The literal separator before a spaced-dash suffix, kept when content is retained. */
  separator?: string;
  ambiguous: boolean;
};

type QualifierClassification =
  | {
      kind: "automatic";
      rules: AutomaticRule[];
      retainedContent?: string;
      removedContent?: string;
    }
  | { kind: "mixed"; retainedContent?: string }
  | { kind: "disabled" }
  | { kind: "unknown" };

type AutomaticPattern = {
  rules: AutomaticRule[];
  pattern: RegExp;
};

const YEAR = String.raw`\d{4}`;
const ORDINAL_UNIT = String.raw`(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)`;
const ORDINAL_WORD = String.raw`(?:${ORDINAL_UNIT}|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|thirtieth|fortieth|fiftieth|sixtieth|seventieth|eightieth|ninetieth|hundredth|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]${ORDINAL_UNIT})`;
// "25th", "Twenty-Fifth" and "10 Year" all name an anniversary.
const ORDINAL = String.raw`(?:\d+(?:st|nd|rd|th)|\d+[\s-]years?|${ORDINAL_WORD})`;
// "2021 - Remaster" belongs together; leaving "2021" behind would invent a new qualifier.
const MASTERING = String.raw`(?:(?:${YEAR}\s*-\s*|${YEAR}\s+)?(?:digital\s+)?remaster(?:ed|ing)?(?:\s+(?:version|audio|${YEAR}))?|re:masters?)`;
// Engineer-credited mastering such as "2019 Bob Ludwig Remastering".
const CREDITED_MASTERING = String.raw`${YEAR}\s+(?!(?:[\p{L}.'-]+\s+){0,2}(?:live|demo|mix|remix|edit|mono|stereo|version|acoustic)\b)(?:[\p{L}.'-]+\s+){1,3}remastering`;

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
    pattern: new RegExp(`^(?:${ORDINAL}\\s+)?anniversary\\s+(?:${MASTERING}|master)$`, "iu"),
  },
  {
    rules: ["anniversary", "expanded"],
    pattern: new RegExp(`^(?:${ORDINAL}\\s+)?anniversary\\s+expanded(?:\\s+(?:edition|version))?$`, "iu"),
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
  { rules: ["remaster"], pattern: new RegExp(`^${CREDITED_MASTERING}$`, "iu") },
  { rules: ["anniversary"], pattern: new RegExp(`^(?:${ORDINAL}\\s+)?anniversary(?:\\s+(?:edition|version))?$`, "iu") },
  { rules: ["reissue"], pattern: new RegExp(`^(?:${YEAR}\\s+)?reissue(?:\\s+(?:edition|version))?$`, "iu") },
  { rules: ["collectors_edition"], pattern: /^collector(?:'|\u2019)?s?\s+edition$/iu },
  { rules: ["bonus_track"], pattern: /^bonus(?:\s+tracks?)?(?:\s+(?:edition|version))?$/iu },
  { rules: ["extended_version"], pattern: /^extended\s+version$/iu },
];

const SUPPORTED_TOKEN = /\b(?:super\s+deluxe|deluxe|expanded|remaster(?:ed|ing)?|re:masters?|anniversary|reissue|collector(?:'|\u2019)?s?|bonus\s+tracks?|extended\s+version)\b/iu;
const MASTERING_FRAGMENT = new RegExp(MASTERING, "iu");

function normalizeQualifier(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

function mentionedRules(value: string): AutomaticRule[] {
  const rules: AutomaticRule[] = [];
  if (/\bsuper\s+deluxe\b/iu.test(value)) rules.push("super_deluxe");
  else if (/\bdeluxe\b/iu.test(value)) rules.push("deluxe");
  if (/\bexpanded\b/iu.test(value)) rules.push("expanded");
  if (/\b(?:remaster(?:ed|ing)?|re:masters?)\b/iu.test(value)) rules.push("remaster");
  if (/\banniversary\b/iu.test(value)) rules.push("anniversary");
  if (/\breissue\b/iu.test(value)) rules.push("reissue");
  if (/\bcollector(?:'|\u2019)?s?\b/iu.test(value)) rules.push("collectors_edition");
  if (/\bbonus\s+tracks?\b/iu.test(value)) rules.push("bonus_track");
  if (/\bextended\s+version\b/iu.test(value)) rules.push("extended_version");
  return rules;
}

// Separators and conjunctions that only join the mastering fragment to the rest.
const FRAGMENT_LEADING_CONNECTOR = /^\s*(?:[,;/&+\-\u2013\u2014]|and\b)\s*/iu;
const FRAGMENT_TRAILING_CONNECTOR = /\s*(?:[,;/&+\-\u2013\u2014]|\band)\s*$/iu;
// Explicit list separators inside one qualifier: "Demo - Bonus Track", "UK Version / Extended Version".
const LABEL_SEPARATOR = /\s*[,;/]\s*|\s+[-\u2013\u2014]\s+/gu;

function trimFragmentBoundary(value: string, side: "start" | "end"): string {
  return side === "start"
    ? value.replace(FRAGMENT_LEADING_CONNECTOR, "").replace(/^\s+/u, "")
    : value.replace(FRAGMENT_TRAILING_CONNECTOR, "").replace(/\s+$/u, "");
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

function exactRules(value: string): AutomaticRule[] | null {
  const normalized = normalizeQualifier(value);
  return AUTO_PATTERNS.find((candidate) => candidate.pattern.test(normalized))?.rules ?? null;
}

/**
 * Finds an exact enabled label that is split from the rest of the qualifier by
 * an explicit separator at either end, and returns the text that would remain.
 */
function removeSeparatedLabel(
  value: string,
  enabledAutomaticRules: ReadonlySet<AutomaticRule>,
): string | null {
  const separators = Array.from(value.matchAll(LABEL_SEPARATOR));
  if (separators.length === 0) return null;
  const isEnabledLabel = (part: string) =>
    exactRules(part)?.every((rule) => enabledAutomaticRules.has(rule)) === true;

  const last = separators[separators.length - 1];
  const lastIndex = last.index ?? 0;
  const tail = value.slice(lastIndex + last[0].length);
  const head = value.slice(0, lastIndex);
  if (head.trim() && isEnabledLabel(tail)) return head;

  const first = separators[0];
  const firstIndex = first.index ?? 0;
  const lead = value.slice(0, firstIndex);
  const rest = value.slice(firstIndex + first[0].length);
  if (rest.trim() && isEnabledLabel(lead)) return rest;
  return null;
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
      : { kind: "disabled" };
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
    const retainedContent = removeSeparatedLabel(value, enabledAutomaticRules);
    return retainedContent === null ? { kind: "mixed" } : { kind: "mixed", retainedContent };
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
  const match = /^(.*\S)(\s+[-\u2013\u2014]\s+)([^()[\]]+?)\s*$/u.exec(value);
  if (!match) return null;

  return {
    start: match[1].length,
    content: match[3],
    delimiter: "spaced_dash",
    separator: match[2],
    ambiguous: false,
  };
}

function parseTerminalSuffix(value: string): Suffix | null {
  return parseDelimitedSuffix(value) ?? parseDashSuffix(value);
}

// Apple Music's own release-type suffix stays at the end of the album name.
const APPLE_RELEASE_TYPE = /^(?:EP|Single)$/u;

/** Rewrites only the suffix content, keeping its delimiters and anything after it. */
function replaceSuffixContent(value: string, suffix: Suffix, content: string): string {
  if (suffix.delimiter === "spaced_dash") {
    return `${value.slice(0, suffix.start)}${suffix.separator ?? " - "}${content}`;
  }
  const contentEnd = suffix.start + 1 + suffix.content.length;
  return `${value.slice(0, suffix.start + 1)}${content}${value.slice(contentEnd)}`;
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
  // Recognized labels whose rule is disabled stay in place, byte-for-byte,
  // while earlier blocks are still examined.
  let keptTail = "";
  const removed: RemovedQualifier[] = [];

  while (true) {
    const suffix = parseTerminalSuffix(remaining);
    if (!suffix) break;

    const keep = () => {
      const before = remaining.slice(0, suffix.start);
      const trimmed = trimRedundantSeparatorWhitespace(before);
      if (!trimmed.trim()) return false;
      keptTail = `${before.slice(trimmed.length)}${remaining.slice(suffix.start)}${keptTail}`;
      remaining = trimmed;
      return true;
    };

    if (suffix.delimiter === "spaced_dash" && APPLE_RELEASE_TYPE.test(suffix.content)) {
      if (keep()) continue;
      break;
    }

    if (suffix.ambiguous) {
      if (SUPPORTED_TOKEN.test(suffix.content)) {
        const inner = normalizeMusicName(suffix.content, enabledAutomaticRules);
        // "((Live) [2019 Remastering])" leaves "(Live)"; drop the now-redundant wrapper.
        const wrapped = parseDelimitedSuffix(inner.proposed);
        const innerContent = wrapped && wrapped.start === 0 && !wrapped.ambiguous &&
            inner.proposed.trimEnd().length === wrapped.content.length + 2
          ? wrapped.content
          : inner.proposed;
        const proposed = inner.disposition === "automatic" && innerContent.trim()
          ? `${replaceSuffixContent(remaining, suffix, innerContent)}${keptTail}`
          : original;
        return reviewResult(original, proposed, "Nested qualifier syntax needs review.");
      }
      break;
    }

    const classification = classifyQualifier(suffix.content, enabledAutomaticRules);

    if (classification.kind === "mixed") {
      const proposed = classification.retainedContent === undefined
        ? trimRedundantSeparatorWhitespace(remaining.slice(0, suffix.start))
        : replaceSuffixContent(remaining, suffix, classification.retainedContent);
      return reviewResult(
        original,
        proposed.trim() ? `${proposed}${keptTail}` : original,
        "A supported cleanup label shares a qualifier with other text.",
      );
    }

    if (classification.kind === "disabled") {
      if (keep()) continue;
      break;
    }

    if (classification.kind === "unknown") break;
    removed.unshift({
      original: classification.removedContent ?? suffix.content,
      delimiter: suffix.delimiter,
      rules: classification.rules,
    });
    remaining = classification.retainedContent === undefined
      ? trimRedundantSeparatorWhitespace(remaining.slice(0, suffix.start))
      : replaceSuffixContent(remaining, suffix, classification.retainedContent);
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
    proposed: `${remaining}${keptTail}`,
    disposition: "automatic",
    reason: "Supported trailing edition qualifier can be removed.",
    removedQualifiers: removed,
  };
}
