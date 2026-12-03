import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Serves the pdf.js files the source viewer needs in the browser: the
 * worker script and the data for fonts, character maps and image decoders.
 *
 * They come from the copy of pdfjs-dist that react-pdf itself uses. Worker
 * and viewer must be the same pdf.js version, and the app's own pdfjs-dist
 * (used on the server) is a different one — importing "pdfjs-dist" here
 * would hand the browser the wrong worker. Nothing is fetched from a CDN.
 */

const ALLOWED = new Map<string, string>([
  ["build/pdf.worker.min.mjs", "text/javascript; charset=utf-8"],
]);
const ALLOWED_DIRS = ["cmaps", "standard_fonts", "wasm"];
const TYPES: Record<string, string> = {
  ".bcmap": "application/octet-stream",
  ".pfb": "application/octet-stream",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
};

// Walks up from cwd like findPdfjsAssetRoot in lib/ai/images.ts, and for
// the same reason: require.resolve() gives no real path in bundled code.
let rootPromise: Promise<string | null> | null = null;

function findViewerPdfjs(): Promise<string | null> {
  if (!rootPromise) {
    rootPromise = (async () => {
      let dir = process.cwd();
      for (let depth = 0; depth < 6; depth += 1) {
        for (const candidate of [
          // react-pdf's own copy, when its version differs from the app's
          path.join(dir, "node_modules/react-pdf/node_modules/pdfjs-dist"),
          // one shared copy: then it is the one react-pdf resolves too
          path.join(dir, "node_modules/pdfjs-dist"),
        ]) {
          try {
            await fs.access(path.join(candidate, "build/pdf.worker.min.mjs"));
            return candidate;
          } catch {
            // try the next one
          }
        }
        const parent = path.dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
      return null;
    })();
  }
  return rootPromise;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await context.params;
  const relative = segments.join("/");
  const type =
    ALLOWED.get(relative) ??
    (ALLOWED_DIRS.includes(segments[0]) && segments.length === 2
      ? TYPES[path.extname(relative).toLowerCase()]
      : undefined);
  if (!type || segments.some((segment) => segment.startsWith("."))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const root = await findViewerPdfjs();
  if (!root) {
    return NextResponse.json({ error: "pdf.js not found" }, { status: 500 });
  }
  const file = path.resolve(root, relative);
  if (!file.startsWith(path.resolve(root) + path.sep)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const bytes = await fs.readFile(file);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": type,
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
