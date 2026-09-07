import type { ProposalRow } from "./types.js";

const COLUMNS = [
  "app_row_id",
  "music_persistent_id",
  "original_song",
  "proposed_song",
  "original_album",
  "proposed_album",
  "artist",
  "source_summary",
  "cloud_status",
  "local_file_evidence",
  "eligibility",
  "action_type",
  "reason",
] as const;

function escapeCsv(value: string): string {
  return /[",\r\n]/u.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function serializePreviewCsv(rows: readonly ProposalRow[]): string {
  const lines = [COLUMNS.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.persistentId,
        row.title.original,
        row.title.proposed,
        row.album.original,
        row.album.proposed,
        row.artist,
        row.sourceSummary,
        row.cloudStatus ?? "",
        row.localFileLabel,
        row.eligibility.state,
        row.actionTypes.join("+"),
        row.reasons.join(" | "),
      ]
        .map((value) => escapeCsv(String(value)))
        .join(","),
    );
  }
  return `${lines.join("\r\n")}\r\n`;
}

export function encodePreviewCsvUtf8(rows: readonly ProposalRow[]): Uint8Array {
  return new TextEncoder().encode(serializePreviewCsv(rows));
}
