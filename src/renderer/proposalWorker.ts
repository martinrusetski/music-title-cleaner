import { createProposalRows, type ProposalRow } from "./proposals";
import type { MusicScan } from "../music/types";
import type { PreviewSettings } from "./viewTypes";

type Request = { scan: MusicScan; settings: PreviewSettings };
type Response = { ok: true; proposals: ProposalRow[] } | { ok: false; message: string };

self.onmessage = (event: MessageEvent<Request>) => {
  try {
    const proposals = createProposalRows(event.data.scan, event.data.settings);
    self.postMessage({ ok: true, proposals } satisfies Response);
  } catch (error) {
    self.postMessage({
      ok: false,
      message: error instanceof Error ? error.message : "The preview could not be prepared.",
    } satisfies Response);
  }
};
