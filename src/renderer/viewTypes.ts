export type ReviewStatus = "ready" | "review" | "not-eligible";

export interface ReviewRow {
  id: string;
  persistentId: string;
  discNumber: number;
  trackNumber: number;
  trackCount: number;
  originalSong: string;
  proposedSong?: string;
  originalAlbum: string;
  proposedAlbum?: string;
  artist: string;
  source: string;
  cloudStatus: string;
  localEvidence: string;
  status: ReviewStatus;
  statusLabel: string;
  reason: string;
  actionType: string;
  selectionEnabled: boolean;
  conflictingRecords?: string[];
}

export interface PreviewSettings {
  songNames: boolean;
  albumNames: boolean;
  deluxe: boolean;
  superDeluxe: boolean;
  expanded: boolean;
  remaster: boolean;
  anniversary: boolean;
  reissue: boolean;
  collectorsEdition: boolean;
  bonusTrack: boolean;
  extendedVersion: boolean;
}

export const DEFAULT_SETTINGS: PreviewSettings = {
  songNames: true,
  albumNames: true,
  deluxe: true,
  superDeluxe: true,
  expanded: true,
  remaster: true,
  anniversary: true,
  reissue: true,
  collectorsEdition: true,
  bonusTrack: true,
  extendedVersion: true,
};
