import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { historyBatchHasIncompleteAlbumRename, historyBatchNeedsRecovery, type HistoryBatch } from "../shared/history.js";

function parseBatch(value: string): HistoryBatch {
  const parsed = JSON.parse(value) as HistoryBatch;
  if (parsed.version !== 1 || !parsed.id || !Array.isArray(parsed.operations)) {
    throw new Error("History contains an unsupported record.");
  }
  return parsed;
}

export class HistoryStore {
  private readonly database: DatabaseSync;

  constructor(directory: string) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    chmodSync(directory, 0o700);
    const databasePath = path.join(directory, "history.sqlite3");
    this.database = new DatabaseSync(databasePath);
    chmodSync(databasePath, 0o600);
    this.database.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS batches (
        id TEXT PRIMARY KEY,
        library_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        status TEXT NOT NULL,
        record_json TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS batches_created_at ON batches(created_at DESC);
    `);
  }

  save(batch: HistoryBatch): void {
    this.database.prepare(`
      INSERT INTO batches (id, library_id, created_at, updated_at, status, record_json)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        updated_at = excluded.updated_at,
        status = excluded.status,
        record_json = excluded.record_json
    `).run(
      batch.id,
      batch.libraryId,
      batch.createdAt,
      batch.updatedAt,
      batch.status,
      JSON.stringify(batch),
    );
  }

  get(batchId: string): HistoryBatch | null {
    const row = this.database.prepare("SELECT record_json FROM batches WHERE id = ?").get(batchId) as { record_json: string } | undefined;
    return row ? parseBatch(row.record_json) : null;
  }

  list(): HistoryBatch[] {
    const rows = this.database.prepare("SELECT record_json FROM batches ORDER BY created_at DESC").all() as Array<{ record_json: string }>;
    return rows.map((row) => parseBatch(row.record_json));
  }

  forget(batchId: string): boolean {
    const history = this.list();
    const batch = history.find((candidate) => candidate.id === batchId) ?? null;
    if (!batch) return false;
    if (historyBatchNeedsRecovery(batch) || historyBatchHasIncompleteAlbumRename(batch, history)) {
      throw new Error("This record is still needed for recovery and cannot be forgotten.");
    }
    this.database.prepare("DELETE FROM batches WHERE id = ?").run(batchId);
    return true;
  }

  recoverInterrupted(): HistoryBatch[] {
    const recovered: HistoryBatch[] = [];
    for (const batch of this.list()) {
      if (!(["prepared", "running", "restoring"] as const).includes(batch.status as "prepared" | "running" | "restoring")) continue;
      let changed = false;
      for (const operation of batch.operations) {
        if (operation.status === "sending") {
          operation.status = "unknown";
          operation.error = "The app stopped before this write was confirmed.";
          changed = true;
        } else if (operation.status === "pending") {
          operation.status = "skipped";
          operation.error = "The app stopped before this write was sent.";
          changed = true;
        }
        if (operation.restoreStatus === "sending") {
          operation.restoreStatus = "unknown";
          operation.restoreError = "The app stopped before this restore was confirmed.";
          changed = true;
        } else if (operation.restoreStatus === "pending") {
          operation.restoreStatus = "skipped";
          operation.restoreError = "The app stopped before this restore was sent.";
          changed = true;
        }
      }
      if (changed || batch.status !== "needs_attention") {
        batch.status = batch.operations.some((operation) => operation.status === "unknown" || operation.restoreStatus === "unknown")
          ? "needs_attention"
          : batch.operations.some((operation) => operation.status === "applied")
            ? "partial"
            : "failed";
        batch.updatedAt = new Date().toISOString();
        this.save(batch);
        recovered.push(batch);
      }
    }
    return recovered;
  }

  close(): void {
    this.database.close();
  }
}
