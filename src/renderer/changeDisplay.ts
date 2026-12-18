export interface DeletedChangeParts {
  before: string;
  deleted: string;
  after: string;
}

/** Returns a single contiguous deletion while preserving the surrounding text verbatim. */
export function deletedChangeParts(
  original: string,
  proposed: string,
): DeletedChangeParts | null {
  if (proposed === original || proposed.length >= original.length) return null;

  let prefixLength = 0;
  while (
    prefixLength < proposed.length &&
    original[prefixLength] === proposed[prefixLength]
  ) {
    prefixLength += 1;
  }

  let suffixLength = 0;
  while (
    suffixLength < proposed.length - prefixLength &&
    original[original.length - 1 - suffixLength] === proposed[proposed.length - 1 - suffixLength]
  ) {
    suffixLength += 1;
  }

  if (prefixLength + suffixLength !== proposed.length) return null;

  // A deletion can sit in several places with the same result: removing "Deluxe / " or "eluxe / D" from
  // "(Deluxe / Dance Mix)" both leave "(Dance Mix)". Slide it left and keep the place that best follows words.
  let start = prefixLength;
  let end = original.length - suffixLength;
  let best = { start, end, score: wordBoundaryScore(original, start, end) };
  while (start > 0 && original[start - 1] === original[end - 1]) {
    start -= 1;
    end -= 1;
    const score = wordBoundaryScore(original, start, end);
    if (score > best.score) best = { start, end, score };
  }
  return {
    before: original.slice(0, best.start),
    deleted: original.slice(best.start, best.end),
    after: original.slice(best.end),
  };
}

const isWordCharacter = (character: string | undefined) => character !== undefined && /[\p{L}\p{N}]/u.test(character);

/** One point for each end of the deletion that falls between words rather than inside one. */
function wordBoundaryScore(text: string, start: number, end: number): number {
  const startsCleanly = !isWordCharacter(text[start - 1]) || !isWordCharacter(text[start]);
  const endsCleanly = !isWordCharacter(text[end - 1]) || !isWordCharacter(text[end]);
  return Number(startsCleanly) + Number(endsCleanly);
}
