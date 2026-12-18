import type {
  EligibilityInput,
  EligibilityResult,
  LocationEvidence,
  TrackClass,
} from "./types.js";

const INELIGIBLE_CLOUD_STATUSES = new Set([
  "no longer available",
  "removed",
  "error",
  "duplicate",
  "ineligible",
  "not uploaded",
]);

const CANDIDATE_CLOUD_STATUSES = new Set<TrackClass>([
  "subscription",
  "matched",
  "uploaded",
  "purchased",
]);

function titleCase(value: string): string {
  return value.replace(/(^|\s)\S/gu, (letter) => letter.toUpperCase());
}

export function localFileLabel(
  evidence: LocationEvidence,
): EligibilityResult["localFileLabel"] {
  switch (evidence) {
    case "local_file_exposed":
      return "Local file exposed";
    case "no_local_file_exposed":
      return "No local file exposed";
    case "unresolved":
      return "Unresolved";
  }
}

export function classifyEligibility(
  input: EligibilityInput,
  validatedCandidateClasses: ReadonlySet<TrackClass> = new Set(),
): EligibilityResult {
  const result = (
    state: EligibilityResult["state"],
    candidateClass: TrackClass | null,
    reason: string,
  ): EligibilityResult => ({
    state,
    candidateClass,
    reason,
    backupRecommended:
      state === "eligible" &&
      (candidateClass === "matched" ||
        candidateClass === "uploaded" ||
        candidateClass === "local_only"),
    localFileLabel: localFileLabel(input.locationEvidence),
  });

  if (input.metadataReadable === false) {
    return result("review_needed", null, "Music didn’t return a name for this song.");
  }

  if (input.cloudStatus === "prerelease") {
    return result(
      "not_eligible",
      null,
      "Prerelease tracks are excluded. Rescan after release.",
    );
  }

  if (input.cloudStatus && INELIGIBLE_CLOUD_STATUSES.has(input.cloudStatus)) {
    return result(
      "not_eligible",
      null,
      `Music marks this song as “${titleCase(input.cloudStatus)}”.`,
    );
  }

  if (input.cloudStatus === "unknown" || input.trackClass === "unknown") {
    return result("review_needed", null, "Track source or cloud status is unresolved.");
  }

  if (input.locationEvidence === "unresolved") {
    return result("review_needed", input.trackClass, "Music didn’t say whether this song has a file.");
  }

  if (
    input.locationExpected === true &&
    input.locationEvidence === "no_local_file_exposed"
  ) {
    return result("review_needed", input.trackClass, "Music can’t find this song’s file.");
  }

  let candidateClass: TrackClass | null = null;
  if (
    input.cloudStatus &&
    CANDIDATE_CLOUD_STATUSES.has(input.cloudStatus as TrackClass)
  ) {
    candidateClass = input.cloudStatus as TrackClass;
  } else if (input.trackClass === "local_only" && input.cloudStatus === null) {
    candidateClass = "local_only";
  }

  if (!candidateClass) {
    return result(
      "review_needed",
      null,
      "This kind of song isn’t supported.",
    );
  }

  if (!validatedCandidateClasses.has(candidateClass)) {
    return result(
      "review_needed",
      candidateClass,
      "This kind of song isn’t supported yet.",
    );
  }

  // A song that passes needs no explanation: its change speaks for itself.
  return result("eligible", candidateClass, "");
}
