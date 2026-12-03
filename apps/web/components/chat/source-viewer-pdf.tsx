"use client";

import {
  type ComponentProps,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FileTextIcon,
  MinusIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { TooltipIconButton } from "@/components/ui/tooltip-icon-button";
import { findQuote, markRun, type QuoteRange } from "@/lib/sources/quote-match";
import { useAiStore } from "@/stores/ai-store";
import type { SourceViewerTarget } from "@/stores/source-viewer-store";

/**
 * The PDF inside the source viewer: all pages below each other, opened at
 * the cited page, with the quoted passage marked (see
 * docs/adr/0002-source-viewer.md). Loaded lazily by source-viewer.tsx —
 * pdf.js is large and only needed after the first click on a source.
 */

// Worker and data files come from this app (app/api/pdfjs), never a CDN.
pdfjs.GlobalWorkerOptions.workerSrc = "/api/pdfjs/build/pdf.worker.min.mjs";
const PDF_OPTIONS = {
  cMapUrl: "/api/pdfjs/cmaps/",
  standardFontDataUrl: "/api/pdfjs/standard_fonts/",
  wasmUrl: "/api/pdfjs/wasm/",
};

type PdfDocument = Parameters<
  NonNullable<ComponentProps<typeof Document>["onLoadSuccess"]>
>[0];
type PdfPage = Parameters<
  NonNullable<ComponentProps<typeof Page>["onLoadSuccess"]>
>[0];
type TextRenderer = NonNullable<
  ComponentProps<typeof Page>["customTextRenderer"]
>;

const MARK_CLASS = "source-quote-mark";
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
// A4 portrait, until the first page says otherwise.
const DEFAULT_RATIO = Math.SQRT2;
// Without a page in the reference, the quote is looked for from the start.
const MAX_SEARCH_PAGES = 40;

interface QuoteMark {
  page: number;
  exact: boolean;
  byItem: Map<number, QuoteRange[]>;
}

type QuoteState = "none" | "searching" | "exact" | "partial" | "missing";

const QUOTE_STATUS: Record<
  Exclude<QuoteState, "none">,
  (page: number) => string
> = {
  searching: () => "Looking for the passage …",
  exact: (page) => `Marked on page ${page}`,
  partial: (page) => `Found in part on page ${page}`,
  missing: (page) => `Not found word for word around page ${page}`,
};

export default function SourceViewerPdf({
  target,
  onClose,
}: {
  target: SourceViewerTarget;
  onClose: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const visibleRef = useRef(new Set<number>());
  // After a click the view should rest on the cited place. Page heights are
  // estimates until a page has loaded, so the layout still moves for a
  // moment; while `settling`, every such move puts the view back. The
  // reader's first own scroll, key or page button ends it.
  const settling = useRef(false);
  const settledGoal = useRef<object | null>(null);
  // Where the reader is, as a share of the whole document, to keep the
  // place through a zoom or a resize.
  const fraction = useRef(0);
  const lastPageWidth = useRef(0);

  const [pdf, setPdf] = useState<PdfDocument | null>(null);
  const [ratio, setRatio] = useState(DEFAULT_RATIO);
  const [ratios, setRatios] = useState<Record<number, number>>({});
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [visible, setVisible] = useState<ReadonlySet<number>>(new Set());
  const [current, setCurrent] = useState(target.page ?? 1);
  const [pageInput, setPageInput] = useState<string | null>(null);
  const [mark, setMark] = useState<QuoteMark | null>(null);
  const [quoteState, setQuoteState] = useState<QuoteState>("none");
  const [goal, setGoal] = useState<{ page: number; nonce: number } | null>(
    null,
  );

  const name = useAiStore(
    (state) =>
      state.sources.find((source) => source.id === target.sourceId)
        ?.originalName,
  );
  const numPages = pdf?.numPages ?? 0;
  const pageWidth = Math.max(240, Math.floor((width - 32) * zoom));

  // --- size of the pane ----------------------------------------------------
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setWidth(scroller.clientWidth);
    // Dragging the divider fires this constantly; every change re-renders
    // the visible pages, so wait until the width has settled.
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => setWidth(scroller.clientWidth), 120);
    });
    observer.observe(scroller);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  // --- which pages are near the visible part -------------------------------
  // A source can have hundreds of pages; only those near the view are
  // rendered, the others are empty boxes of the right size.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !pdf) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const next = new Set(visibleRef.current);
        for (const entry of entries) {
          const page = Number((entry.target as HTMLElement).dataset.page);
          if (entry.isIntersecting) next.add(page);
          else next.delete(page);
        }
        visibleRef.current = next;
        setVisible(next);
      },
      { root: scroller, rootMargin: "100% 0px" },
    );
    for (const element of pageRefs.current.values()) observer.observe(element);
    return () => observer.disconnect();
  }, [pdf]);

  // --- where to go: the cited page, and the quote on or next to it ---------
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    const last = pdf.numPages;
    const wanted = Math.min(Math.max(target.page ?? 1, 1), last);
    const quote = target.quote;
    setMark(null);
    setGoal({ page: wanted, nonce: target.nonce });
    if (!quote) {
      setQuoteState("none");
      return;
    }
    setQuoteState("searching");
    // The page number in a reference is sometimes off by one (a quote that
    // starts at the bottom of the page before), so the neighbours count too.
    const candidates =
      target.page == null
        ? Array.from(
            { length: Math.min(last, MAX_SEARCH_PAGES) },
            (_, index) => index + 1,
          )
        : [wanted, wanted + 1, wanted - 1].filter(
            (page) => page >= 1 && page <= last,
          );
    (async () => {
      let found: QuoteMark | null = null;
      for (const number of candidates) {
        const page = await pdf.getPage(number);
        const content = await page.getTextContent();
        if (cancelled) return;
        const match = findQuote(
          content.items.map((item) => ("str" in item ? item.str : null)),
          quote,
        );
        if (!match) continue;
        const byItem = new Map<number, QuoteRange[]>();
        for (const range of match.ranges) {
          byItem.set(range.item, [...(byItem.get(range.item) ?? []), range]);
        }
        const candidate = { page: number, exact: match.exact, byItem };
        if (match.exact) {
          found = candidate;
          break;
        }
        found ??= candidate;
      }
      if (cancelled) return;
      if (!found) {
        setQuoteState("missing");
        return;
      }
      setMark(found);
      setQuoteState(found.exact ? "exact" : "partial");
      setGoal({ page: found.page, nonce: target.nonce });
    })().catch(() => {
      if (!cancelled) setQuoteState("missing");
    });
    return () => {
      cancelled = true;
    };
  }, [pdf, target.nonce, target.page, target.quote]);

  const scrollToPage = useCallback((page: number) => {
    const scroller = scrollerRef.current;
    const element = pageRefs.current.get(page);
    if (!scroller || !element) return;
    scroller.scrollTop = element.offsetTop - 8;
    setCurrent(page);
  }, []);

  // Puts the view on the cited place: the marked passage once its page has
  // text, the top of the cited page until then. Only while `settling`.
  const settle = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!settling.current || !goal || !scroller) return;
    const marked = mark
      ? pageRefs.current.get(mark.page)?.querySelector(`mark.${MARK_CLASS}`)
      : null;
    if (!marked || !mark) {
      scrollToPage(goal.page);
      return;
    }
    const offset =
      marked.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop += offset - scroller.clientHeight / 3;
    setCurrent(mark.page);
  }, [goal, mark, scrollToPage]);

  const ready = width > 0 && numPages > 0;
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!ready || !goal || !scroller) return;
    if (settledGoal.current !== goal) {
      settledGoal.current = goal;
      settling.current = true;
    }
    if (settling.current) {
      settle();
    } else if (lastPageWidth.current !== pageWidth) {
      // Zoom or a new pane width: stay at the same place in the document.
      scroller.scrollTop = fraction.current * scroller.scrollHeight;
    }
    lastPageWidth.current = pageWidth;
    // ratio and ratios are listed because they move the layout.
  }, [ready, goal, ratio, ratios, pageWidth, settle]);

  const renderText = useCallback<TextRenderer>(
    ({ str, itemIndex, pageNumber }) =>
      markRun(
        str,
        mark && mark.page === pageNumber
          ? (mark.byItem.get(itemIndex) ?? [])
          : [],
        MARK_CLASS,
      ),
    [mark],
  );

  // --- the page the reader is on -------------------------------------------
  const frame = useRef(0);
  const handleScroll = useCallback(() => {
    const now = scrollerRef.current;
    if (now && now.scrollHeight > 0) {
      fraction.current = now.scrollTop / now.scrollHeight;
    }
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const probe = scroller.scrollTop + scroller.clientHeight * 0.3;
      let best = 0;
      for (const page of visibleRef.current) {
        const element = pageRefs.current.get(page);
        if (element && element.offsetTop <= probe && page > best) best = page;
      }
      if (best > 0) setCurrent(best);
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const notePageSize = useCallback((number: number, page: PdfPage) => {
    const next = page.originalHeight / page.originalWidth;
    if (!Number.isFinite(next)) return;
    setRatios((known) =>
      Math.abs((known[number] ?? 0) - next) < 0.001
        ? known
        : { ...known, [number]: next },
    );
  }, []);

  const handleLoaded = useCallback((document: PdfDocument) => {
    setPdf(document);
    void document
      .getPage(1)
      .then((page) => {
        const viewport = page.getViewport({ scale: 1 });
        setRatio(viewport.height / viewport.width);
      })
      .catch(() => {});
  }, []);

  const pages = useMemo(
    () => Array.from({ length: numPages }, (_, index) => index + 1),
    [numPages],
  );

  const release = useCallback(() => {
    settling.current = false;
  }, []);

  const goToPage = (page: number) => {
    release();
    scrollToPage(page);
  };

  const stepZoom = (direction: 1 | -1) => {
    release();
    const index = ZOOM_STEPS.findIndex((step) => step >= zoom);
    const next =
      ZOOM_STEPS[(index < 0 ? ZOOM_STEPS.length : index) + direction];
    if (next) setZoom(next);
  };

  const submitPage = () => {
    const page = Number(pageInput);
    setPageInput(null);
    if (Number.isInteger(page) && page >= 1 && page <= numPages) {
      goToPage(page);
    }
  };

  const newTabHref = `${target.fileUrl}#page=${current}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-1 border-b px-2">
        <FileTextIcon className="ml-1 size-4 shrink-0 text-muted-foreground" />
        <span
          className="min-w-0 flex-1 truncate px-1 font-medium text-sm"
          title={name ?? target.label}
        >
          {name ?? target.label ?? "Source"}
        </span>
        {numPages > 0 ? (
          <>
            <TooltipIconButton
              tooltip="Previous page"
              aria-label="Previous page"
              disabled={current <= 1}
              onClick={() => goToPage(current - 1)}
            >
              <ChevronLeftIcon className="size-4" />
            </TooltipIconButton>
            <input
              aria-label="Page"
              inputMode="numeric"
              className="h-6 w-10 rounded-md border bg-transparent text-center text-xs tabular-nums outline-none focus:border-ring"
              value={pageInput ?? String(current)}
              onChange={(event) => setPageInput(event.target.value)}
              onFocus={(event) => event.target.select()}
              onBlur={submitPage}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
            <span className="pr-1 text-muted-foreground text-xs tabular-nums">
              / {numPages}
            </span>
            <TooltipIconButton
              tooltip="Next page"
              aria-label="Next page"
              disabled={current >= numPages}
              onClick={() => goToPage(current + 1)}
            >
              <ChevronRightIcon className="size-4" />
            </TooltipIconButton>
            <TooltipIconButton
              tooltip="Zoom out"
              aria-label="Zoom out"
              disabled={zoom <= ZOOM_STEPS[0]}
              onClick={() => stepZoom(-1)}
            >
              <MinusIcon className="size-4" />
            </TooltipIconButton>
            <button
              type="button"
              className="w-10 rounded-md text-center text-muted-foreground text-xs tabular-nums hover:text-foreground"
              title="Fit to width"
              onClick={() => {
                release();
                setZoom(1);
              }}
            >
              {Math.round(zoom * 100)}%
            </button>
            <TooltipIconButton
              tooltip="Zoom in"
              aria-label="Zoom in"
              disabled={zoom >= (ZOOM_STEPS.at(-1) ?? 3)}
              onClick={() => stepZoom(1)}
            >
              <PlusIcon className="size-4" />
            </TooltipIconButton>
          </>
        ) : null}
        <TooltipIconButton
          tooltip="Open in a new tab"
          aria-label="Open in a new tab"
          asChild
        >
          <a href={newTabHref} target="_blank" rel="noreferrer">
            <ExternalLinkIcon className="size-4" />
          </a>
        </TooltipIconButton>
        <TooltipIconButton tooltip="Close" aria-label="Close" onClick={onClose}>
          <XIcon className="size-4" />
        </TooltipIconButton>
      </div>

      {target.quote && quoteState !== "none" ? (
        <div className="flex shrink-0 items-baseline gap-2 border-b px-3 py-1.5 text-xs leading-5">
          <span className="line-clamp-2 min-w-0 flex-1 text-muted-foreground">
            „{target.quote}“
          </span>
          <span
            role="status"
            className={
              quoteState === "missing"
                ? "shrink-0 text-amber-600 dark:text-amber-400"
                : "shrink-0 text-muted-foreground"
            }
          >
            {QUOTE_STATUS[quoteState](mark?.page ?? goal?.page ?? current)}
          </span>
        </div>
      ) : null}

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        onWheel={release}
        onPointerDown={release}
        onTouchMove={release}
        onKeyDown={release}
        className="relative min-h-0 flex-1 overflow-auto bg-muted/40"
        data-source-viewer-pages=""
      >
        <Document
          file={target.fileUrl}
          options={PDF_OPTIONS}
          onLoadSuccess={handleLoaded}
          loading={
            <p className="p-4 text-muted-foreground text-sm">Loading …</p>
          }
          error={
            <p className="p-4 text-sm">
              This file cannot be shown here.{" "}
              <a
                className="underline"
                href={newTabHref}
                target="_blank"
                rel="noreferrer"
              >
                Open it in a new tab
              </a>
            </p>
          }
          className="flex w-max min-w-full flex-col items-center gap-3 px-4 py-3"
        >
          {pages.map((number) => (
            <div
              key={number}
              data-page={number}
              ref={(element) => {
                if (element) pageRefs.current.set(number, element);
                else pageRefs.current.delete(number);
              }}
              style={{
                width: pageWidth,
                height: Math.round(pageWidth * (ratios[number] ?? ratio)),
              }}
              className="shrink-0 overflow-hidden bg-white shadow-sm ring-1 ring-black/10"
            >
              {width > 0 && visible.has(number) ? (
                <Page
                  pageNumber={number}
                  width={pageWidth}
                  renderAnnotationLayer={false}
                  customTextRenderer={renderText}
                  onLoadSuccess={(page) => notePageSize(number, page)}
                  onRenderTextLayerSuccess={settle}
                  loading={null}
                />
              ) : null}
            </div>
          ))}
        </Document>
      </div>
    </div>
  );
}
