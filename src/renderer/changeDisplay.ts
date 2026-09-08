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
  const deletionEnd = original.length - suffixLength;
  return {
    before: original.slice(0, prefixLength),
    deleted: original.slice(prefixLength, deletionEnd),
    after: original.slice(deletionEnd),
  };
}
