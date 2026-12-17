import type { AutomaticRule } from "../domain/types.js";

export type MetadataField = "name" | "album";

export interface MetadataChangeInput {
  original: string;
  intended: string;
  approval?: "automatic" | "manual";
}

export interface ApplyTrackInput {
  persistentId: string;
  databaseId?: string;
  artist: string;
  albumArtist: string;
  albumGroupId: string;
  currentTitle: string;
  currentAlbum: string;
  title?: MetadataChangeInput;
  album?: MetadataChangeInput;
}

export interface ApplyRequest {
  libraryId: string;
  automaticRules: AutomaticRule[];
  tracks: ApplyTrackInput[];
}

export type PreflightIssueCode =
  | "invalid-request"
  | "library-changed"
  | "track-missing"
  | "value-changed"
  | "incomplete-album"
  | "album-collision"
  | "title-collision";

export interface PreflightIssue {
  code: PreflightIssueCode;
  message: string;
  persistentIds: string[];
}

export type ApplyOperationStatus =
  | "pending"
  | "sending"
  | "applied"
  | "skipped"
  | "failed"
  | "unknown";

export type RestoreOperationStatus =
  | "pending"
  | "sending"
  | "restored"
  | "skipped"
  | "failed"
  | "unknown";

export type HistoryBatchStatus =
  | "prepared"
  | "running"
  | "completed"
  | "failed"
  | "partial"
  | "needs_attention"
  | "restoring"
  | "partially_restored"
  | "restored";

export interface HistoryOperation {
  id: string;
  persistentId: string;
  databaseId?: string;
  artist: string;
  albumArtist: string;
  albumGroupId: string;
  trackTitle: string;
  trackAlbum: string;
  field: MetadataField;
  originalValue: string;
  intendedValue: string;
  approval?: "automatic" | "manual";
  status: ApplyOperationStatus;
  verifiedValue?: string;
  error?: string;
  appliedAt?: string;
  restoreStatus?: RestoreOperationStatus;
  restoreVerifiedValue?: string;
  restoreError?: string;
  restoredAt?: string;
}

export interface HistoryBatch {
  version: 1;
  id: string;
  libraryId: string;
  createdAt: string;
  updatedAt: string;
  status: HistoryBatchStatus;
  operations: HistoryOperation[];
}

/** Only operations confirmed by the action that just finished. */
export type SnapshotUpdate = Pick<HistoryBatch, "libraryId" | "operations">;

export function historyBatchNeedsRecovery(batch: HistoryBatch): boolean {
  if (batch.status === "prepared" || batch.status === "running" || batch.status === "restoring") return true;
  return batch.operations.some((operation) =>
    operation.status === "pending" || operation.status === "sending" || operation.status === "unknown" ||
    operation.restoreStatus === "pending" || operation.restoreStatus === "sending" || operation.restoreStatus === "unknown",
  );
}

export function historyBatchHasIncompleteAlbumRename(
  batch: HistoryBatch,
  history: readonly HistoryBatch[] = [batch],
): boolean {
  const laterValues = new Map<string, string>();
  const laterBatches = history
    .filter((candidate) => candidate.libraryId === batch.libraryId && candidate.createdAt > batch.createdAt)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  for (const candidate of laterBatches) {
    for (const operation of candidate.operations) {
      if (operation.status !== "applied") continue;
      if (operation.restoreStatus === "pending" || operation.restoreStatus === "sending" || operation.restoreStatus === "unknown") continue;
      laterValues.set(
        `${operation.persistentId}\0${operation.field}`,
        operation.restoreStatus === "restored" ? operation.originalValue : operation.intendedValue,
      );
    }
  }

  const groups = new Map<string, HistoryOperation[]>();
  for (const operation of batch.operations) {
    if (operation.field !== "album") continue;
    groups.set(operation.albumGroupId, [...(groups.get(operation.albumGroupId) ?? []), operation]);
  }
  return [...groups.values()].some((operations) => {
    const activeApplied = operations.filter((operation) => {
      const key = `${operation.persistentId}\0${operation.field}`;
      if (laterValues.has(key)) return laterValues.get(key) === operation.intendedValue;
      return operation.status === "applied" && operation.restoreStatus !== "restored";
    }).length;
    return activeApplied > 0 && activeApplied < operations.length;
  });
}

export interface SafetyTrackRecord {
  persistentId: string;
  databaseId?: string;
  itemId?: string;
  name: string;
  album: string;
  artist: string;
  albumArtist: string;
  cloudStatus?: string;
  trackClass?: string;
  releaseDate?: string;
}

export interface SafetyScan {
  libraryId: string;
  tracks: SafetyTrackRecord[];
}

export type ConditionalWriteStatus =
  | "applied"
  | "stale"
  | "missing"
  | "identity_mismatch"
  | "library_mismatch";

export interface ConditionalWriteResult {
  status: ConditionalWriteStatus;
  value?: string;
  message?: string;
}

export type ApplyResult =
  | { ok: true; batch: HistoryBatch; snapshotUpdate: SnapshotUpdate; snapshotWarning?: string }
  | { ok: false; code: "busy" | "preflight-failed" | "write-failed"; message: string; issues?: PreflightIssue[] };

export type RestoreEligibility =
  | "ready"
  | "already-restored"
  | "changed-since-cleanup"
  | "missing"
  | "unresolved";

export interface RestorePreviewItem {
  operationId: string;
  eligibility: RestoreEligibility;
  currentValue?: string;
  message: string;
}

export type RestorePreviewResult =
  | { ok: true; batchId: string; items: RestorePreviewItem[] }
  | { ok: false; message: string };

export type RestoreResult =
  | { ok: true; batch: HistoryBatch; snapshotUpdate: SnapshotUpdate; snapshotWarning?: string }
  | { ok: false; code: "busy" | "preflight-failed" | "restore-failed"; message: string; issues?: PreflightIssue[] };

export interface WriterProgress {
  phase: "applying" | "restoring";
  completed: number;
  total: number;
  /** Persistent IDs whose field write finished with this update, one entry per field. */
  done?: string[];
  /** Persistent IDs being written next, so the interface can mark the current songs. */
  active?: string[];
}

export type ForgetHistoryResult =
  | { ok: true }
  | { ok: false; message: string };
