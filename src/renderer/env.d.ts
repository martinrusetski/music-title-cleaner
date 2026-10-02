/// <reference types="vite/client" />
import type { MusicNormalizerApi } from "../shared/api";

declare global {
  interface Window {
    musicNormalizer: MusicNormalizerApi;
  }
}

export {};
