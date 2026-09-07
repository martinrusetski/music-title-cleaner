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
    return result("review_needed", null, "Expected metadata could not be read.");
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
      `Cloud status '${input.cloudStatus}' is not eligible.`,
    );
  }

  if (input.cloudStatus === "unknown" || input.trackClass === "unknown") {
    return result("review_needed", null, "Track source or cloud status is unresolved.");
  }

  if (input.locationEvidence === "unresolved") {
    return result("review_needed", input.trackClass, "Local-file evidence is unresolved.");
  }

  if (
    input.locationExpected === true &&
    input.locationEvidence === "no_local_file_exposed"
  ) {
    return result("review_needed", input.trackClass, "An expected local file was not exposed.");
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
      "The available source and cloud evidence do not identify a supported class.",
    );
  }

  if (!validatedCandidateClasses.has(candidateClass)) {
    return result(
      "review_needed",
      candidateClass,
      `The ${candidateClass.replaceAll("_", " ")} class has not passed controlled validation.`,
    );
  }

  return result("eligible", candidateClass, "Track class passed controlled validation.");
}
