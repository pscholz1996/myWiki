"use client";

import type { ReactNode } from "react";
import { FileTextIcon } from "lucide-react";
import { openSourceLink } from "@/stores/source-viewer-store";

function plainText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  return Array.isArray(node) ? node.map(plainText).join("") : "";
}

/**
 * The compact clickable label for a source reference. A click opens the
 * source in the viewer beside the chat, at the cited page; with Ctrl or the
 * middle button it opens in a new tab, as any link does. Used for inline
 * references in an answer and inside the elements of an ```openui block.
 */
export function SourceChip({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) =>
        openSourceLink(event, { href, label: plainText(children) || undefined })
      }
      className="source-chip mx-0.5 inline-flex translate-y-[-1px] items-center gap-1 rounded-full border px-1.5 py-px align-middle text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <FileTextIcon className="size-3 shrink-0" />
      {children}
    </a>
  );
}
