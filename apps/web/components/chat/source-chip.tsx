import type { ReactNode } from "react";
import { FileTextIcon } from "lucide-react";

/**
 * The compact clickable label for a source reference: opens the source file
 * at the cited page in a new tab. Used for inline references in an answer
 * and inside the elements of an ```openui block.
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
      className="source-chip mx-0.5 inline-flex translate-y-[-1px] items-center gap-1 rounded-full border px-1.5 py-px align-middle text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <FileTextIcon className="size-3 shrink-0" />
      {children}
    </a>
  );
}
