export interface DeletedSuffixParts {
  retained: string;
  deleted: string;
}

/** The normalizer only removes terminal text and preserves the retained prefix verbatim. */
export function deletedSuffixParts(
  original: string,
  proposed: string,
): DeletedSuffixParts | null {
  if (proposed === original || !original.startsWith(proposed)) return null;
  return {
    retained: proposed,
    deleted: original.slice(proposed.length),
  };
}
