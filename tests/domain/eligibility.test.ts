import { describe, expect, it } from "vitest";
import { classifyEligibility, type EligibilityInput } from "../../src/domain";

const base: EligibilityInput = {
  cloudStatus: "subscription",
  trackClass: "subscription",
  locationEvidence: "no_local_file_exposed",
};

describe("classifyEligibility", () => {
  it("accepts a validated subscription without treating no file as streaming", () => {
    expect(
      classifyEligibility(base, new Set(["subscription"])),
    ).toMatchObject({
      state: "eligible",
      candidateClass: "subscription",
      localFileLabel: "No local file exposed",
    });
  });

  it.each([
    "prerelease",
    "no longer available",
    "removed",
    "error",
    "duplicate",
    "ineligible",
    "not uploaded",
  ] as const)("rejects cloud status %s", (cloudStatus) => {
    expect(classifyEligibility({ ...base, cloudStatus }).state).toBe("not_eligible");
  });

  it("keeps an unvalidated candidate class in review", () => {
    expect(classifyEligibility(base)).toMatchObject({
      state: "review_needed",
      candidateClass: "subscription",
    });
  });

  it("treats a local-only owned track as its own candidate class", () => {
    expect(
      classifyEligibility(
        {
          cloudStatus: null,
          trackClass: "local_only",
          locationEvidence: "local_file_exposed",
        },
        new Set(["local_only"]),
      ),
    ).toMatchObject({
      state: "eligible",
      candidateClass: "local_only",
      backupRecommended: true,
      localFileLabel: "Local file exposed",
    });
  });

  it("requires review for unreadable metadata or unresolved location evidence", () => {
    expect(classifyEligibility({ ...base, metadataReadable: false }).state).toBe(
      "review_needed",
    );
    expect(
      classifyEligibility({ ...base, locationEvidence: "unresolved" }).state,
    ).toBe("review_needed");
  });

  it("flags a missing file only when that file was expected", () => {
    expect(
      classifyEligibility(
        { ...base, trackClass: "local_only", cloudStatus: null, locationExpected: true },
        new Set(["local_only"]),
      ).state,
    ).toBe("review_needed");
  });
});
