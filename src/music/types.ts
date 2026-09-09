export interface MusicCapability {
  libraryId: string;
  count: number;
  collections: Array<{
    kind: "file" | "url" | "shared";
    count: number;
  }>;
}

export interface MusicTrackRecord {
  persistentId: string | null;
  databaseId: string | null;
  name: string | null;
  album: string | null;
  artist: string | null;
  albumArtist: string | null;
  cloudStatus: string | null;
  trackClass: string | null;
  mediaKind: string | null;
  releaseDate: string | null;
  modificationDate?: string | null;
  sortName: string | null;
  sortAlbum: string | null;
  trackNumber: number;
  discNumber: number;
  trackCount: number;
  discCount: number;
  duration: number;
  compilation: boolean;
  hasLocation: boolean;
}

export type ScanStage =
  | "connecting"
  | "reading"
  | "checking"
  | "preparing";

export interface ScanProgress {
  stage: ScanStage;
  completed: number;
  total: number;
}

export interface MusicScan {
  libraryId: string;
  scannedAt: string;
  tracks: MusicTrackRecord[];
}
