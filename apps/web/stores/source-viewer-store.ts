import type { MouseEvent } from "react";
import { create } from "zustand";
import { parseSourceLink } from "@/lib/sources/source-link";
import { useAiStore } from "@/stores/ai-store";

/**
 * What the source viewer beside the chat shows (see
 * docs/adr/0002-source-viewer.md). It opens only through openSourceLink —
 * a click on a source reference — and closes through its own button.
 */

export interface SourceViewerTarget {
  sourceId: string;
  fileUrl: string;
  /** Page to open at; null opens the first page. */
  page: number | null;
  /** A passage to find and mark on that page, when the reference has one. */
  quote?: string;
  /** What the reference was called, shown until the source is known. */
  label?: string;
  /** Changes on every click, so clicking the same reference jumps again. */
  nonce: number;
}

interface SourceViewerState {
  target: SourceViewerTarget | null;
  open: (target: Omit<SourceViewerTarget, "nonce">) => void;
  close: () => void;
}

export const useSourceViewerStore = create<SourceViewerState>((set, get) => ({
  target: null,
  open: (target) =>
    set({ target: { ...target, nonce: (get().target?.nonce ?? 0) + 1 } }),
  close: () => set({ target: null }),
}));

/**
 * Click handler for a source reference: opens the viewer instead of a new
 * tab. A click with a modifier key or another mouse button keeps the
 * browser's behaviour (new tab), and so does a source that is no PDF.
 */
export function openSourceLink(
  event: MouseEvent<HTMLElement>,
  link: { href: string; quote?: string; label?: string },
): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  const target = parseSourceLink(link.href);
  if (!target) return;
  // A source of another library (?project=…) is not in the list; the
  // viewer then finds out by itself whether the file is a PDF.
  const known = useAiStore
    .getState()
    .sources.find((source) => source.id === target.sourceId);
  if (known && known.kind !== "pdf") return;
  event.preventDefault();
  useSourceViewerStore.getState().open({
    ...target,
    quote: link.quote?.trim() || undefined,
    label: link.label,
  });
}
