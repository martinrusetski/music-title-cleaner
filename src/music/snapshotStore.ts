import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SnapshotUpdate } from "../shared/history.js";
import { applyHistoryBatchToScan } from "./scanReconciliation.js";
import type { MusicScan } from "./types.js";

function isMusicScan(value: unknown): value is MusicScan {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<MusicScan>;
  return typeof candidate.libraryId === "string" &&
    typeof candidate.scannedAt === "string" &&
    Array.isArray(candidate.tracks);
}

export class SnapshotStore {
  constructor(private readonly directory: string) {}

  private snapshotPath(libraryId: string): string {
    const libraryKey = createHash("sha256").update(libraryId).digest("hex").slice(0, 20);
    return path.join(this.directory, `${libraryKey}.json`);
  }

  private async ensureDirectory(): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await chmod(this.directory, 0o700);
  }

  private async readSnapshot(filePath: string): Promise<MusicScan | null> {
    try {
      const parsed: unknown = JSON.parse(await readFile(filePath, "utf8"));
      return isMusicScan(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  async load(libraryId: string): Promise<MusicScan | null> {
    return this.readSnapshot(this.snapshotPath(libraryId));
  }

  async loadLatest(): Promise<MusicScan | null> {
    try {
      const entries = await readdir(this.directory, { withFileTypes: true });
      const candidates = await Promise.all(entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
        .map(async (entry) => {
          const filePath = path.join(this.directory, entry.name);
          return { filePath, modified: (await stat(filePath)).mtimeMs };
        }));
      candidates.sort((left, right) => right.modified - left.modified);
      for (const candidate of candidates) {
        const scan = await this.readSnapshot(candidate.filePath);
        if (scan) return scan;
      }
      return null;
    } catch {
      return null;
    }
  }

  async save(scan: MusicScan): Promise<void> {
    await this.ensureDirectory();
    const destination = this.snapshotPath(scan.libraryId);
    const temporary = path.join(this.directory, `.${path.basename(destination)}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, JSON.stringify(scan), { encoding: "utf8", mode: 0o600 });
      await chmod(temporary, 0o600);
      await rename(temporary, destination);
      await chmod(destination, 0o600);
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
  }

  async apply(batch: SnapshotUpdate): Promise<MusicScan | null> {
    const scan = await this.load(batch.libraryId);
    if (!scan) return null;
    const updated = applyHistoryBatchToScan(scan, batch);
    if (updated !== scan) await this.save(updated);
    return updated;
  }
}
