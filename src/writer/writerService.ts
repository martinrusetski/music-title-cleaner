import { randomUUID } from "node:crypto";
import type { HistoryStore } from "../history/historyStore.js";
import type { MusicMutationAdapter } from "../music/appleMusicWriter.js";
import {
  historyBatchNeedsRecovery,
  type ApplyRequest,
  type ApplyResult,
  type ConditionalWriteResult,
  type HistoryBatch,
  type HistoryOperation,
  type MetadataField,
  type RestorePreviewItem,
  type RestorePreviewResult,
  type RestoreResult,
  type SafetyScan,
  type WriterProgress,
} from "../shared/history.js";
import { applyRequestFromRestore, preflightApply } from "./preflight.js";

const MUSIC_WRITE_BATCH_SIZE = 25;

function fieldValue(track: { name: string; album: string }, field: MetadataField): string {
  return field === "name" ? track.name : track.album;
}

function comparisonKey(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-US");
}

function operationsForRequest(request: ApplyRequest): HistoryOperation[] {
  const operations: HistoryOperation[] = [];
  for (const track of request.tracks) {
    if (track.title) {
      operations.push({
        id: randomUUID(),
        persistentId: track.persistentId,
        databaseId: track.databaseId,
        artist: track.artist,
        albumArtist: track.albumArtist,
        albumGroupId: track.albumGroupId,
        trackTitle: track.currentTitle,
        trackAlbum: track.currentAlbum,
        field: "name",
        originalValue: track.title.original,
        intendedValue: track.title.intended,
        approval: track.title.approval ?? "automatic",
        status: "pending",
      });
    }
  }
  for (const track of request.tracks) {
    if (track.album) {
      operations.push({
        id: randomUUID(),
        persistentId: track.persistentId,
        databaseId: track.databaseId,
        artist: track.artist,
        albumArtist: track.albumArtist,
        albumGroupId: track.albumGroupId,
        trackTitle: track.currentTitle,
        trackAlbum: track.currentAlbum,
        field: "album",
        originalValue: track.album.original,
        intendedValue: track.album.intended,
        approval: track.album.approval ?? "automatic",
        status: "pending",
      });
    }
  }
  return operations;
}

function finalApplyStatus(batch: HistoryBatch): HistoryBatch["status"] {
  if (batch.operations.some((operation) => operation.status === "unknown" || operation.status === "sending")) return "needs_attention";
  if (batch.operations.every((operation) => operation.status === "applied")) return "completed";
  return batch.operations.some((operation) => operation.status === "applied") ? "partial" : "failed";
}

function finalRestoreStatus(batch: HistoryBatch): HistoryBatch["status"] {
  const applied = batch.operations.filter((operation) => operation.status === "applied");
  if (applied.some((operation) => operation.restoreStatus === "unknown" || operation.restoreStatus === "sending")) return "needs_attention";
  if (applied.some((operation) => operation.restoreStatus === "failed" || operation.restoreStatus === "skipped")) {
    return applied.some((operation) => operation.restoreStatus === "restored") ? "partially_restored" : "needs_attention";
  }
  if (applied.length > 0 && applied.every((operation) => operation.restoreStatus === "restored")) return "restored";
  if (applied.some((operation) => operation.restoreStatus === "restored")) return "partially_restored";
  return finalApplyStatus(batch);
}

export class WriterService {
  private busy = false;
  private stopRequested = false;

  constructor(
    private readonly store: HistoryStore,
    private readonly adapter: MusicMutationAdapter,
    private readonly onProgress?: (progress: WriterProgress) => void,
  ) {}

  private save(batch: HistoryBatch): void {
    batch.updatedAt = new Date().toISOString();
    this.store.save(batch);
  }

  private hasUnresolvedHistory(): boolean {
    return this.store.list().some(historyBatchNeedsRecovery);
  }

  private allowedPriorAlbumDestinationIds(
    request: ApplyRequest,
    current: SafetyScan,
  ): ReadonlyMap<string, ReadonlySet<string>> {
    const requestedGroups = new Map<string, string>();
    for (const track of request.tracks) {
      if (track.album?.approval === "manual") requestedGroups.set(track.albumGroupId, track.album.intended);
    }
    if (requestedGroups.size === 0) return new Map();

    const currentById = new Map(current.tracks.map((track) => [track.persistentId, track]));
    const allowed = new Map<string, Set<string>>();
    for (const batch of this.store.list()) {
      if (batch.libraryId !== request.libraryId) continue;
      for (const operation of batch.operations) {
        if (operation.field !== "album" || operation.status !== "applied" || operation.restoreStatus === "restored") continue;
        const intended = requestedGroups.get(operation.albumGroupId);
        if (!intended || comparisonKey(operation.intendedValue) !== comparisonKey(intended)) continue;
        const currentTrack = currentById.get(operation.persistentId);
        if (!currentTrack || comparisonKey(currentTrack.album) !== comparisonKey(intended)) continue;
        const ids = allowed.get(operation.albumGroupId) ?? new Set<string>();
        ids.add(operation.persistentId);
        allowed.set(operation.albumGroupId, ids);
      }
    }
    return allowed;
  }

  private laterActiveFields(batch: HistoryBatch): Set<string> {
    const fields = new Set<string>();
    for (const candidate of this.store.list()) {
      if (candidate.id === batch.id || candidate.libraryId !== batch.libraryId || candidate.createdAt <= batch.createdAt) continue;
      for (const operation of candidate.operations) {
        if (operation.status === "applied" && operation.restoreStatus !== "restored") {
          fields.add(`${operation.persistentId}\0${operation.field}`);
        }
      }
    }
    return fields;
  }

  isBusy(): boolean {
    return this.busy;
  }

  requestStopAfterCurrent(): void {
    this.stopRequested = true;
  }

  private stopPending(batch: HistoryBatch, restoring: boolean, message: string): void {
    for (const operation of batch.operations) {
      if (restoring && operation.restoreStatus === "pending") {
        operation.restoreStatus = "skipped";
        operation.restoreError = message;
      } else if (!restoring && operation.status === "pending") {
        operation.status = "skipped";
        operation.error = message;
      }
    }
    this.save(batch);
  }

  private async reconcileBatchFromState(batch: HistoryBatch, current: SafetyScan): Promise<void> {
    if (current.libraryId !== batch.libraryId) return;
    const tracks = new Map(current.tracks.map((track) => [track.persistentId, track]));
    let changed = false;
    for (const operation of batch.operations) {
      let track = tracks.get(operation.persistentId);
      const applyUnresolved = operation.status === "sending" || operation.status === "unknown";
      const restoreUnresolved = operation.restoreStatus === "sending" || operation.restoreStatus === "unknown";
      if (!applyUnresolved && !restoreUnresolved) continue;
      if (!track) {
        track = await this.adapter.readTrack(operation.persistentId, operation.databaseId, batch.libraryId) ?? undefined;
        if (track) tracks.set(track.persistentId, track);
      }
      if (!track) {
        if (applyUnresolved) {
          operation.status = "skipped";
          operation.error = "The interrupted song can no longer be found. It will not be retried.";
        }
        if (restoreUnresolved) {
          operation.restoreStatus = "skipped";
          operation.restoreError = "The interrupted song can no longer be found. It will not be retried.";
        }
        changed = true;
        continue;
      }
      const value = fieldValue(track, operation.field);
      if (applyUnresolved) {
        if (value === operation.intendedValue) {
          operation.status = "applied";
          operation.verifiedValue = value;
          operation.appliedAt ??= new Date().toISOString();
          operation.error = undefined;
          changed = true;
        } else if (value === operation.originalValue) {
          const confirmation = await this.adapter.readTrack(operation.persistentId, operation.databaseId, batch.libraryId);
          const confirmedValue = confirmation ? fieldValue(confirmation, operation.field) : undefined;
          if (confirmedValue === operation.originalValue) {
            operation.status = "failed";
            operation.verifiedValue = confirmedValue;
            operation.error = "Two checks found that the interrupted write was not applied.";
            changed = true;
          } else if (confirmedValue === operation.intendedValue) {
            operation.status = "applied";
            operation.verifiedValue = confirmedValue;
            operation.appliedAt ??= new Date().toISOString();
            operation.error = undefined;
            changed = true;
          } else {
            operation.status = "skipped";
            operation.verifiedValue = confirmedValue;
            operation.error = confirmation
              ? "The value changed after the interrupted write. It will not be overwritten or retried."
              : "The interrupted song can no longer be found. It will not be retried.";
            changed = true;
          }
        } else {
          operation.status = "skipped";
          operation.verifiedValue = value;
          operation.error = "The value changed after the interrupted write. It will not be overwritten or retried.";
          changed = true;
        }
      }
      if (restoreUnresolved) {
        if (value === operation.originalValue) {
          operation.restoreStatus = "restored";
          operation.restoreVerifiedValue = value;
          operation.restoredAt ??= new Date().toISOString();
          operation.restoreError = undefined;
          changed = true;
        } else if (value === operation.intendedValue) {
          const confirmation = await this.adapter.readTrack(operation.persistentId, operation.databaseId, batch.libraryId);
          const confirmedValue = confirmation ? fieldValue(confirmation, operation.field) : undefined;
          if (confirmedValue === operation.intendedValue) {
            operation.restoreStatus = "failed";
            operation.restoreVerifiedValue = confirmedValue;
            operation.restoreError = "Two checks found that the interrupted restore was not applied.";
            changed = true;
          } else if (confirmedValue === operation.originalValue) {
            operation.restoreStatus = "restored";
            operation.restoreVerifiedValue = confirmedValue;
            operation.restoredAt ??= new Date().toISOString();
            operation.restoreError = undefined;
            changed = true;
          } else {
            operation.restoreStatus = "skipped";
            operation.restoreVerifiedValue = confirmedValue;
            operation.restoreError = confirmation
              ? "The value changed after the interrupted restore. It will not be overwritten or retried."
              : "The interrupted song can no longer be found. It will not be retried.";
            changed = true;
          }
        } else {
          operation.restoreStatus = "skipped";
          operation.restoreVerifiedValue = value;
          operation.restoreError = "The value changed after the interrupted restore. It will not be overwritten or retried.";
          changed = true;
        }
      }
    }
    if (changed) {
      batch.status = batch.operations.some((operation) => operation.status === "unknown" || operation.restoreStatus === "unknown")
        ? "needs_attention"
        : batch.operations.some((operation) => operation.restoreStatus)
          ? finalRestoreStatus(batch)
          : finalApplyStatus(batch);
      this.save(batch);
    }
  }

  private async reconcileWriteError(
    batch: HistoryBatch,
    operation: HistoryOperation,
    expected: string,
    intended: string,
    error: unknown,
  ): Promise<ConditionalWriteResult & { uncertain?: boolean }> {
    const message = error instanceof Error ? error.message : "Music did not confirm the write.";
    try {
      const track = await this.adapter.readTrack(operation.persistentId, operation.databaseId, batch.libraryId);
      if (!track) return { status: "missing", message };
      const current = fieldValue(track, operation.field);
      if (current === intended) return { status: "applied", value: current };
      if (current === expected) return { status: "stale", value: current, message, uncertain: true };
      return { status: "stale", value: current, message, uncertain: true };
    } catch {
      return { status: "stale", message, uncertain: true };
    }
  }

  private async sendOperation(
    batch: HistoryBatch,
    operation: HistoryOperation,
    expected: string,
    intended: string,
    restoring: boolean,
    itemId?: string,
  ): Promise<void> {
    if (restoring) operation.restoreStatus = "sending";
    else operation.status = "sending";
    this.save(batch);

    let result: ConditionalWriteResult & { uncertain?: boolean };
    try {
      result = await this.adapter.writeIfCurrent({
        libraryId: batch.libraryId,
        persistentId: operation.persistentId,
        databaseId: operation.databaseId,
        itemId,
        field: operation.field,
        expected,
        intended,
      });
    } catch (error) {
      result = await this.reconcileWriteError(batch, operation, expected, intended, error);
    }

    this.recordOperationResult(operation, result, intended, restoring);
    this.save(batch);
  }

  private recordOperationResult(
    operation: HistoryOperation,
    result: ConditionalWriteResult & { uncertain?: boolean },
    intended: string,
    restoring: boolean,
  ): void {
    const now = new Date().toISOString();
    if (restoring) {
      operation.restoreVerifiedValue = result.value;
      if (result.status === "applied" && result.value === intended) {
        operation.restoreStatus = "restored";
        operation.restoredAt = now;
      } else if (result.uncertain) {
        operation.restoreStatus = "unknown";
        operation.restoreError = result.message ?? "The restore outcome is unknown.";
      } else {
        operation.restoreStatus = result.status === "stale" || result.status === "missing" || result.status === "identity_mismatch" || result.status === "library_mismatch" ? "skipped" : "failed";
        operation.restoreError = result.message ?? "The current value no longer matches the applied value.";
      }
    } else {
      operation.verifiedValue = result.value;
      if (result.status === "applied" && result.value === intended) {
        operation.status = "applied";
        operation.appliedAt = now;
      } else if (result.uncertain) {
        operation.status = "unknown";
        operation.error = result.message ?? "The write outcome is unknown.";
      } else {
        operation.status = result.status === "stale" || result.status === "missing" || result.status === "identity_mismatch" || result.status === "library_mismatch" ? "skipped" : "failed";
        operation.error = result.message ?? "Music did not apply this value.";
      }
    }
  }

  private async reconcileBatchError(
    batch: HistoryBatch,
    operations: readonly HistoryOperation[],
    intendedValue: (operation: HistoryOperation) => string,
    restoring: boolean,
    error: unknown,
  ): Promise<void> {
    const message = error instanceof Error ? error.message : "Music did not confirm the batch.";
    try {
      const current = await this.adapter.readSafetyState();
      if (current.libraryId !== batch.libraryId) throw new Error("The active Music library changed while the batch was running.");
      const tracks = new Map(current.tracks.map((track) => [track.persistentId, track]));
      for (const operation of operations) {
        const track = tracks.get(operation.persistentId);
        if (!track) {
          this.recordOperationResult(operation, { status: "missing", message }, intendedValue(operation), restoring);
          continue;
        }
        const value = fieldValue(track, operation.field);
        if (value === intendedValue(operation)) {
          this.recordOperationResult(operation, { status: "applied", value }, intendedValue(operation), restoring);
        } else {
          this.recordOperationResult(operation, { status: "stale", value, message }, intendedValue(operation), restoring);
        }
      }
    } catch {
      for (const operation of operations) {
        if (restoring) {
          operation.restoreStatus = "unknown";
          operation.restoreError = message;
        } else {
          operation.status = "unknown";
          operation.error = message;
        }
      }
    }
    this.save(batch);
  }

  private async sendOperations(
    batch: HistoryBatch,
    operations: readonly HistoryOperation[],
    expectedValue: (operation: HistoryOperation) => string,
    intendedValue: (operation: HistoryOperation) => string,
    restoring: boolean,
    itemIdByPersistentId: ReadonlyMap<string, string | undefined>,
  ): Promise<void> {
    if (!this.adapter.writeBatchIfCurrent) {
      for (let index = 0; index < operations.length; index += 1) {
        const operation = operations[index];
        await this.sendOperation(batch, operation, expectedValue(operation), intendedValue(operation), restoring, itemIdByPersistentId.get(operation.persistentId));
        const next = operations[index + 1];
        this.onProgress?.({ phase: restoring ? "restoring" : "applying", completed: index + 1, total: operations.length, done: [operation.persistentId], active: next ? [next.persistentId] : [] });
        if ((restoring ? operation.restoreStatus === "unknown" : operation.status === "unknown") || this.stopRequested) {
          this.stopPending(batch, restoring, operation.status === "unknown" || operation.restoreStatus === "unknown" ? "Music did not confirm the previous write." : "Stopped after the current field.");
          break;
        }
      }
      return;
    }

    const chunkIds = (start: number) => [...new Set(operations.slice(start, start + MUSIC_WRITE_BATCH_SIZE).map((operation) => operation.persistentId))];
    this.onProgress?.({ phase: restoring ? "restoring" : "applying", completed: 0, total: operations.length, active: chunkIds(0) });
    for (let offset = 0; offset < operations.length; offset += MUSIC_WRITE_BATCH_SIZE) {
      if (this.stopRequested) {
        this.stopPending(batch, restoring, "Stopped before the next group of fields.");
        break;
      }

      const chunk = operations.slice(offset, offset + MUSIC_WRITE_BATCH_SIZE);
      for (const operation of chunk) {
        if (restoring) operation.restoreStatus = "sending";
        else operation.status = "sending";
      }
      this.save(batch);

      try {
        const results = await this.adapter.writeBatchIfCurrent(chunk.map((operation) => ({
          libraryId: batch.libraryId,
          persistentId: operation.persistentId,
          databaseId: operation.databaseId,
          itemId: itemIdByPersistentId.get(operation.persistentId),
          field: operation.field,
          expected: expectedValue(operation),
          intended: intendedValue(operation),
        })));
        for (let index = 0; index < chunk.length; index += 1) {
          const operation = chunk[index];
          const result = results[index];
          if (result) {
            this.recordOperationResult(operation, result, intendedValue(operation), restoring);
          } else if (restoring) {
            operation.restoreStatus = "unknown";
            operation.restoreError = "Music returned an incomplete batch result.";
          } else {
            operation.status = "unknown";
            operation.error = "Music returned an incomplete batch result.";
          }
        }
        this.save(batch);
      } catch (error) {
        await this.reconcileBatchError(batch, chunk, intendedValue, restoring, error);
      }

      const nextIds = offset + MUSIC_WRITE_BATCH_SIZE < operations.length ? chunkIds(offset + MUSIC_WRITE_BATCH_SIZE) : [];
      for (let index = 0; index < chunk.length; index += 1) {
        this.onProgress?.({ phase: restoring ? "restoring" : "applying", completed: offset + index + 1, total: operations.length, done: [chunk[index].persistentId], active: nextIds });
      }
      const uncertain = chunk.some((operation) => restoring
        ? operation.restoreStatus === "unknown"
        : operation.status === "unknown");
      const incomplete = chunk.some((operation) => restoring
        ? operation.restoreStatus !== "restored"
        : operation.status !== "applied");
      if (incomplete || this.stopRequested) {
        this.stopPending(
          batch,
          restoring,
          uncertain
            ? "Music did not confirm the previous group of fields."
            : incomplete
              ? "Stopped because Music did not apply the previous group of fields."
              : "Stopped after the current group of fields.",
        );
        break;
      }
    }
  }

  async apply(request: ApplyRequest): Promise<ApplyResult> {
    if (this.busy) return { ok: false, code: "busy", message: "Another Music operation is already running." };
    if (this.hasUnresolvedHistory()) {
      return { ok: false, code: "preflight-failed", message: "An interrupted operation must be checked in History before another batch can start." };
    }
    this.busy = true;
    this.stopRequested = false;
    try {
      let current: SafetyScan;
      try {
        current = await this.adapter.readSafetyState();
      } catch (error) {
        return { ok: false, code: "preflight-failed", message: error instanceof Error ? error.message : "The final Music safety check failed." };
      }
      const issues = preflightApply(request, current, {
        validateNormalizationApproval: true,
        allowedAlbumDestinationIdsByGroup: this.allowedPriorAlbumDestinationIds(request, current),
      });
      if (issues.length > 0) {
        return { ok: false, code: "preflight-failed", message: "The selected changes no longer pass the final safety check.", issues };
      }

      const now = new Date().toISOString();
      const batch: HistoryBatch = {
        version: 1,
        id: randomUUID(),
        libraryId: request.libraryId,
        createdAt: now,
        updatedAt: now,
        status: "prepared",
        operations: operationsForRequest(request),
      };
      this.store.save(batch);
      batch.status = "running";
      this.save(batch);
      const itemIdByPersistentId = new Map(current.tracks.map((track) => [track.persistentId, track.itemId]));

      await this.sendOperations(batch, batch.operations, (operation) => operation.originalValue, (operation) => operation.intendedValue, false, itemIdByPersistentId);
      batch.status = finalApplyStatus(batch);
      this.save(batch);
      return { ok: true, batch, snapshotUpdate: { libraryId: batch.libraryId, operations: batch.operations.filter((operation) => operation.status === "applied") } };
    } catch (error) {
      return { ok: false, code: "write-failed", message: error instanceof Error ? error.message : "The Music operation failed." };
    } finally {
      this.busy = false;
    }
  }

  async previewRestore(batchId: string, operationIds?: string[]): Promise<RestorePreviewResult> {
    if (this.busy) return { ok: false, message: "Another Music operation is already running." };
    this.busy = true;
    try {
      const batch = this.store.get(batchId);
      if (!batch) return { ok: false, message: "This history record no longer exists." };
      const current = await this.adapter.readSafetyState();
      if (current.libraryId !== batch.libraryId) return { ok: false, message: "Music is showing a different library than this history record." };
      await this.reconcileBatchFromState(batch, current);
      const requested = operationIds ? new Set(operationIds) : null;
      const operations = batch.operations.filter((operation) => !requested || requested.has(operation.id));
      return { ok: true, batchId, ...this.previewRestoreFromState(batch, operations, current) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Music could not be checked." };
    } finally {
      this.busy = false;
    }
  }

  async restore(batchId: string, operationIds: string[]): Promise<RestoreResult> {
    if (this.busy) return { ok: false, code: "busy", message: "Another Music operation is already running." };
    if (this.hasUnresolvedHistory()) return { ok: false, code: "preflight-failed", message: "An interrupted operation must be checked before a restore can start." };
    this.busy = true;
    this.stopRequested = false;
    try {
      const batch = this.store.get(batchId);
      if (!batch) return { ok: false, code: "restore-failed", message: "This history record no longer exists." };
      const requestedIds = new Set(operationIds);
      const operations = batch.operations.filter((operation) => requestedIds.has(operation.id));
      if (operations.length === 0 || operations.length !== requestedIds.size) {
        return { ok: false, code: "preflight-failed", message: "No restorable changes were selected." };
      }
      const current = await this.adapter.readSafetyState();
      const preview = this.previewRestoreFromState(batch, operations, current);
      const blocked = preview.items.filter((item) => item.eligibility !== "ready");
      if (blocked.length > 0) {
        return { ok: false, code: "preflight-failed", message: "Some selected values changed after cleanup and cannot be restored safely." };
      }
      const reverseRequest = applyRequestFromRestore(batch, operations);
      const allowedAlbumDestinationIdsByGroup = new Map<string, Set<string>>();
      for (const operation of batch.operations) {
        if (operation.field !== "album") continue;
        const ids = allowedAlbumDestinationIdsByGroup.get(operation.albumGroupId) ?? new Set<string>();
        ids.add(operation.persistentId);
        allowedAlbumDestinationIdsByGroup.set(operation.albumGroupId, ids);
      }
      const issues = preflightApply(reverseRequest, current, { allowedAlbumDestinationIdsByGroup });
      if (issues.length > 0) return { ok: false, code: "preflight-failed", message: "The restore would create a conflict in the current library.", issues };

      batch.status = "restoring";
      for (const operation of operations) operation.restoreStatus = "pending";
      this.save(batch);
      const itemIdByPersistentId = new Map(current.tracks.map((track) => [track.persistentId, track.itemId]));
      await this.sendOperations(batch, operations, (operation) => operation.intendedValue, (operation) => operation.originalValue, true, itemIdByPersistentId);
      batch.status = finalRestoreStatus(batch);
      this.save(batch);
      return { ok: true, batch, snapshotUpdate: { libraryId: batch.libraryId, operations: operations.filter((operation) => operation.restoreStatus === "restored") } };
    } catch (error) {
      return { ok: false, code: "restore-failed", message: error instanceof Error ? error.message : "The restore failed." };
    } finally {
      this.busy = false;
    }
  }

  private previewRestoreFromState(
    batch: HistoryBatch,
    operations: HistoryOperation[],
    current: SafetyScan,
  ): { items: RestorePreviewItem[] } {
    if (current.libraryId !== batch.libraryId) {
      return { items: operations.map((operation) => ({ operationId: operation.id, eligibility: "unresolved", message: "Music is showing a different library." })) };
    }
    const currentMap = new Map(current.tracks.map((track) => [track.persistentId, track]));
    const laterFields = this.laterActiveFields(batch);
    return {
      items: operations.map((operation) => {
        if (operation.status !== "applied") return { operationId: operation.id, eligibility: "unresolved", message: "This change was not confirmed as applied." };
        if (laterFields.has(`${operation.persistentId}\0${operation.field}`)) return { operationId: operation.id, eligibility: "changed-since-cleanup", message: "A later cleanup now owns this field." };
        const track = currentMap.get(operation.persistentId);
        if (!track) return { operationId: operation.id, eligibility: "missing", message: "The song can no longer be found." };
        const value = fieldValue(track, operation.field);
        if (value === operation.intendedValue) return { operationId: operation.id, eligibility: "ready", currentValue: value, message: "Ready to restore." };
        if (value === operation.originalValue) return { operationId: operation.id, eligibility: "already-restored", currentValue: value, message: "Already restored." };
        return { operationId: operation.id, eligibility: "changed-since-cleanup", currentValue: value, message: "Changed since cleanup." };
      }),
    };
  }
}
