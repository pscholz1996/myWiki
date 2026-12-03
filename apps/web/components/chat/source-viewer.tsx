"use client";

import dynamic from "next/dynamic";
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSourceViewerStore } from "@/stores/source-viewer-store";

/**
 * The source viewer: a pane to the right of the chat that shows a cited
 * PDF at the cited page (see docs/adr/0002-source-viewer.md).
 *
 * It exists only while a source is open. It opens through a click on a
 * source reference (openSourceLink) and closes through its own button;
 * nothing else opens it. On a narrow window it covers the chat.
 */

const SourceViewerPdf = dynamic(() => import("./source-viewer-pdf"), {
  ssr: false,
  loading: () => (
    <p className="p-4 text-muted-foreground text-sm">Loading viewer …</p>
  ),
});

const WIDTH_KEY = "mywiki.sourceViewer.width";
const MIN_WIDTH = 320;

export function SourceViewer() {
  const target = useSourceViewerStore((state) => state.target);
  const close = useSourceViewerStore((state) => state.close);
  const paneRef = useRef<HTMLElement>(null);
  const dragging = useRef(false);
  // null: no width chosen yet, the pane takes a little under half.
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(WIDTH_KEY));
      if (stored >= MIN_WIDTH) setWidth(stored);
    } catch {
      // No storage (private window): the default width does.
    }
  }, []);

  if (!target) return null;

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const pane = paneRef.current;
    if (!dragging.current || !pane) return;
    const next = Math.round(pane.getBoundingClientRect().right - event.clientX);
    setWidth(Math.max(MIN_WIDTH, next));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    event.currentTarget.releasePointerCapture(event.pointerId);
    try {
      if (width) localStorage.setItem(WIDTH_KEY, String(width));
    } catch {
      // Not remembered, that is all.
    }
  };

  return (
    <aside
      ref={paneRef}
      aria-label="Source viewer"
      data-source-viewer=""
      style={
        {
          "--viewer-width": width ? `${width}px` : "clamp(22rem, 46%, 48rem)",
        } as CSSProperties
      }
      // md:shrink: when the window is too narrow for the chosen width, the
      // viewer gives way before the chat falls under its own minimum.
      className="absolute inset-0 z-30 flex flex-col border-l bg-background md:relative md:inset-auto md:z-auto md:w-(--viewer-width) md:min-w-80 md:shrink"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the source viewer"
        className="absolute inset-y-0 -left-1 z-10 hidden w-2 cursor-col-resize touch-none transition-colors hover:bg-ring/40 md:block"
        onPointerDown={(event) => {
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      />
      {/* A new file is a new document: start it with a clean state. */}
      <SourceViewerPdf key={target.fileUrl} target={target} onClose={close} />
    </aside>
  );
}
