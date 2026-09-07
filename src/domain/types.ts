export const CLOUD_STATUSES = [
  "subscription",
  "matched",
  "uploaded",
  "purchased",
  "prerelease",
  "unknown",
  "ineligible",
  "removed",
  "error",
  "duplicate",
  "no longer available",
  "not uploaded",
] as const;

export type CloudStatus = (typeof CLOUD_STATUSES)[number];

export type LocationEvidence =
  | "local_file_exposed"
  | "no_local_file_exposed"
  | "unresolved";

export type TrackClass =
  | "subscription"
  | "matched"
  | "uploaded"
  | "purchased"
  | "local_only"
  | "unknown";

export interface EligibilityInput {
  cloudStatus: CloudStatus | null;
  trackClass: TrackClass;
  locationEvidence: LocationEvidence;
  metadataReadable?: boolean;
  locationExpected?: boolean;
}

export type EligibilityState = "eligible" | "review_needed" | "not_eligible";

export interface EligibilityResult {
  state: EligibilityState;
  candidateClass: TrackClass | null;
  reason: string;
  backupRecommended: boolean;
  localFileLabel:
    | "Local file exposed"
    | "No local file exposed"
    | "Unresolved";
}

export type AutomaticRule =
  | "deluxe"
  | "super_deluxe"
  | "expanded";

export type ReviewRule =
  | "remaster"
  | "anniversary"
  | "reissue"
  | "collectors_edition"
  | "bonus_track"
  | "ambiguous_syntax";

export type NormalizationDisposition = "unchanged" | "automatic" | "review";

export interface RemovedQualifier {
  original: string;
  delimiter: "parentheses" | "brackets" | "spaced_dash";
  rule: AutomaticRule | ReviewRule;
}

export interface NormalizationResult {
  original: string;
  proposed: string;
  disposition: NormalizationDisposition;
  reason: string;
  removedQualifiers: RemovedQualifier[];
}

export interface AlbumGroupEvidence {
  /** Stable scan-local group identity supplied by the Music adapter. */
  id: string;
  confidence: "confident" | "ambiguous";
  compilation?: boolean;
}

export interface TrackSnapshot extends EligibilityInput {
  persistentId: string;
  databaseId?: string;
  title: string;
  album: string;
  artist: string;
  albumArtist?: string;
  sourceSummary: string;
  albumGroup: AlbumGroupEvidence;
  discNumber?: number;
  trackNumber?: number;
  durationSeconds?: number;
  releaseDate?: string;
  customSortTitle?: string;
  customSortAlbum?: string;
}

export type ProposalField = "title" | "album";
export type FieldProposalStatus = "unchanged" | "ready" | "review" | "blocked";

export interface FieldProposal {
  field: ProposalField;
  original: string;
  proposed: string;
  status: FieldProposalStatus;
  actionType: "none" | "remove_edition" | "review_qualifier";
  reason: string;
  removedQualifiers: RemovedQualifier[];
}

export interface ProposalConflict {
  kind: "title" | "album";
  rowId: string;
  persistentId: string;
  originalTitle: string;
  originalAlbum: string;
  artist: string;
  reason: string;
}

export type ProposalRowStatus =
  | "ready"
  | "review_needed"
  | "not_eligible"
  | "unchanged";

export interface ProposalRow {
  id: string;
  persistentId: string;
  databaseId?: string;
  artist: string;
  albumArtist: string;
  sourceSummary: string;
  cloudStatus: CloudStatus | null;
  locationEvidence: LocationEvidence;
  localFileLabel: EligibilityResult["localFileLabel"];
  eligibility: EligibilityResult;
  albumGroupId: string;
  albumGroupConfidence: AlbumGroupEvidence["confidence"];
  discNumber?: number;
  trackNumber?: number;
  durationSeconds?: number;
  title: FieldProposal;
  album: FieldProposal;
  status: ProposalRowStatus;
  selectable: boolean;
  actionTypes: Array<FieldProposal["actionType"]>;
  reasons: string[];
  conflicts: ProposalConflict[];
}

export interface NormalizerSettings {
  fields: {
    title: boolean;
    album: boolean;
  };
  automaticRules: ReadonlySet<AutomaticRule>;
}

export interface BuildProposalOptions {
  settings?: {
    fields?: Partial<NormalizerSettings["fields"]>;
    automaticRules?: ReadonlySet<AutomaticRule>;
  };
  validatedCandidateClasses?: ReadonlySet<TrackClass>;
  includeUnchanged?: boolean;
}

export interface SelectionEvaluation {
  selectedRowIds: ReadonlySet<string>;
  hiddenSelectedCount: number;
  conflicts: ProposalConflict[];
  valid: boolean;
}
