"use client";

import {
  Component,
  createContext,
  lazy,
  type ReactNode,
  Suspense,
} from "react";

/**
 * What a follow-up button does with its question. Unset in the chat, where
 * the question is sent as the next message; the preview page sets it so a
 * click there never writes into a real conversation.
 */
export const OpenUiAskContext = createContext<
  ((question: string) => void) | null
>(null);

/**
 * Whether a block shows the line that says how the model did ("OpenUI · 8
 * statements · valid") with the code it wrote. Off in the chat, where it
 * tells the reader nothing; the preview page switches it on.
 */
export const OpenUiDebugContext = createContext(false);

/**
 * An ```openui fenced block from an answer, rendered as interactive
 * elements (experiment, see docs/adr/0001-openui-experiment.md).
 *
 * The renderer is loaded on first use, like mermaid: answers without a
 * block never pay for it. Loading it here, behind the flag below, is also
 * what keeps OpenUI's development widget out of the page.
 */

// In `next dev`, @openuidev/react-lang mounts an "Inspect" widget as a side
// effect of being imported, and that widget loads its code from a public
// CDN (cdn.jsdelivr.net). myWiki shows confidential libraries and should not
// pull in a remote script for this, so the widget must never start. The package checks
// this flag before mounting; setting it before the import switches the
// widget off. Verified against react-lang 1.2.0 — recheck on every upgrade.
const DEVTOOLS_AUTO_MOUNT = Symbol.for("openui.devtools.autoMount");

const OpenUiView = lazy(() => {
  (globalThis as unknown as Record<symbol, boolean>)[DEVTOOLS_AUTO_MOUNT] =
    true;
  return import("./openui-view");
});

function RawBlock({ code }: { code: string }) {
  return (
    <pre>
      <code>{code}</code>
    </pre>
  );
}

// A block the renderer cannot handle must never take the answer down with
// it: fall back to the code the model wrote.
class BlockBoundary extends Component<
  { code: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <RawBlock code={this.props.code} />
    ) : (
      this.props.children
    );
  }
}

export function OpenUiBlock({ code }: { code: string }) {
  return (
    <BlockBoundary code={code}>
      <Suspense fallback={null}>
        <OpenUiView code={code} />
      </Suspense>
    </BlockBoundary>
  );
}
