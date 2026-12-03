"use client";

import { useEffect, useState } from "react";
import { AiMarkdown } from "@/components/chat/markdown";
import {
  OpenUiAskContext,
  OpenUiDebugContext,
} from "@/components/chat/openui-block";
import { SourceViewer } from "@/components/chat/source-viewer";
import { parseSourceLink } from "@/lib/sources/source-link";
import { useSourceViewerStore } from "@/stores/source-viewer-store";
import { createSourceRefExpander } from "@/lib/ai/source-ref-expander";

/**
 * Preview of the ```openui blocks (experiment, see
 * docs/adr/0001-openui-experiment.md): answers two models actually wrote,
 * rendered exactly as the chat renders them — without asking a model and
 * without touching a conversation. Open /experiments/openui.
 *
 * The sources are made up, so the source viewer opens but finds no file; a
 * follow-up button only shows its question here instead of sending it. The
 * form at the top opens the viewer on a real source link, to try page jump
 * and quote marking without a chat.
 */

const FENCE = "```";

interface Sample {
  title: string;
  /** Handles the made-up library knows; others stay unresolved, as in the chat. */
  known: string[];
  text: string;
  block: string;
}

const SAMPLES: Sample[] = [
  {
    title: "Institute model (gemma-4-31B-it) · comparison of four",
    known: ["Q2", "Q9"],
    text: [
      "Der Vergleich der vier Vorgehensmodelle zeigt deutliche Unterschiede in ihrer Struktur und Flexibilität:",
      "",
      "*   **Taktung:** Während das Wasserfallmodell und das V-Modell sequenziell ablaufen, nutzt Scrum Sprints mit höchstens einem Monat Dauer [Q9, S. 6]. Kanban verzichtet auf feste Iterationen und steuert über WIP-Limits [Q9, S. 12].",
      "*   **Umgang mit Änderungen:** Im Wasserfallmodell sind Rücksprünge nicht vorgesehen [Q2, S. 41].",
      "*   **Sicherheitskritische Systeme:** Das V-Modell ordnet jeder Entwurfsebene eine Testebene zu [Q2, S. 44].",
    ].join("\n"),
    block: String.raw`root = Panel([cmp, s1, s2, s3, s4, next])
cmp = Compare(["Wasserfall", "V-Modell", "Scrum", "Kanban"], [r1, r2, r3])
r1 = CompareRow("Taktung", ["Sequenziell [Q2, S. 41]", "Phasenorientiert", "Sprints max. 1 Monat [Q9, S. 6]", "Kontinuierlich (keine Iterationen) [Q9, S. 12]"])
r2 = CompareRow("Änderungen", ["Nicht vorgesehen [Q2, S. 41]", "Strukturiert/Phasenhaft", "Iterativ/Flexibel", "Flussbasiert via WIP-Limits [Q9, S. 12]"])
r3 = CompareRow("Sicherheitskritisch", ["Bedingt", "Sehr geeignet (Testebenen) [Q2, S. 44]", "Bedingt", "Bedingt"])
s1 = SourceCard("[Q2, S. 41]", "Beschreibt die strikte Sequenzialität des Wasserfallmodells.")
s2 = SourceCard("[Q2, S. 44]", "Erklärt die Kopplung von Entwurf und Test im V-Modell.")
s3 = SourceCard("[Q9, S. 6]", "Definiert die Sprint-Dauer in Scrum.")
s4 = SourceCard("[Q9, S. 12]", "Erläutert WIP-Limits und den Verzicht auf Iterationen in Kanban.")
next = FollowUps(["Was genau sind WIP-Limits in Kanban?", "Wie funktioniert die Testebene im V-Modell im Detail?"])`,
  },
  {
    title: "Institute model · FMEA and FTA",
    known: ["Q1", "Q2"],
    text: "Die FMEA ist ein **induktives**, bauteilorientiertes Verfahren [Q1, S. 34]. Die FTA arbeitet **deduktiv** und führt ein Top-Ereignis auf seine Ursachen zurück [Q2, S. 8].",
    block: String.raw`root = Panel([cmp, s1, s2, next])
cmp = Compare(["FMEA", "Fehlerbaumanalyse (FTA)"], [r1, r2, r3])
r1 = CompareRow("Logik", ["Induktiv (Bottom-Up) [Q1, S. 34]", "Deduktiv (Top-Down) [Q2, S. 8]"])
r2 = CompareRow("Ausgangspunkt", ["Einzelne Komponenten/Fehlerarten [Q1, S. 34]", "Unerwünschtes Top-Ereignis [Q2, S. 8]"])
r3 = CompareRow("Bewertung", ["Risikoprioritätszahl (Bedeutung, Auftreten, Entdeckung) [Q1, S. 36]", "Quantitative Ausfallwahrscheinlichkeiten [Q2, S. 11]"])
s1 = SourceCard("[Q1, S. 34]", "Definiert die FMEA als induktives, bauteilorientiertes Verfahren.")
s2 = SourceCard("[Q2, S. 8]", "Beschreibt die FTA als deduktives Verfahren zur Ursachenrückführung.")
next = FollowUps(["Wie wird die Risikoprioritätszahl genau berechnet?", "Was sind Basisereignisse in der FTA?"])`,
  },
  {
    title: "Institute model · requirements, three columns with quotes",
    known: ["Q1", "Q6"],
    text: "Es lassen sich drei wesentliche Arten von Anforderungen unterscheiden: funktionale [Q1, S. 3], nichtfunktionale [Q1, S. 4] und Randbedingungen [Q6, S. 21].",
    block: String.raw`root = Panel([cmp, s1, s2, s3, next])
cmp = Compare(["Funktional", "Nichtfunktional", "Randbedingung"], [r1, r2])
r1 = CompareRow("Inhalt", ["Was das System tun soll [Q1, S. 3]", "Qualitätseigenschaften [Q1, S. 4]", "Einschränkung des Lösungsraums [Q6, S. 21]"])
r2 = CompareRow("Beispiel", ["Funktionen/Features", "Leistung, Wartbarkeit [Q1, S. 4]", "Budget, Normen, Technologien [Q6, S. 21]"])
s1 = SourceCard("[Q1, S. 3]", "Definition funktionaler Anforderungen.", "Funktionale Anforderungen beschreiben, was das System tun soll.")
s2 = SourceCard("[Q1, S. 4]", "Definition nichtfunktionaler Anforderungen.", "Nichtfunktionale Anforderungen beschreiben Qualitätseigenschaften wie Zuverlässigkeit, Leistung oder Wartbarkeit.")
s3 = SourceCard("[Q6, S. 21]", "Definition von Randbedingungen.", "Randbedingungen schränken den Lösungsraum ein, zum Beispiel durch Normen, Budget oder vorgegebene Technologien.")
next = FollowUps(["Wie dokumentiert man diese Anforderungen?", "Was ist der Unterschied zwischen einer Randbedingung und einer nichtfunktionalen Anforderung?"])`,
  },
  {
    title: "Institute model · MBSE, cards only",
    known: ["Q3", "Q4", "Q5"],
    text: "Model-based systems engineering (MBSE) is the formalized application of modeling across a system's lifecycle [Q3, S. 5]. The system model becomes the single source of truth [Q4, S. 2].",
    block: String.raw`root = Panel([s1, s2, s3, next])
s1 = SourceCard("[Q3, S. 5]", "Definition von MBSE", "Model-based systems engineering (MBSE) is the formalized application of modeling to support system requirements, design, analysis, verification and validation activities.")
s2 = SourceCard("[Q4, S. 2]", "Bedeutung des Systemmodells", "In MBSE the system model, not a set of documents, is the primary artifact and single source of truth.")
s3 = SourceCard("[Q5, S. 17]", "Standard-Sprache", "SysML is the most widely used modeling language for MBSE.")
next = FollowUps(["Was ist SysML genau?", "Wie unterscheidet sich MBSE von traditionellem Systems Engineering?"])`,
  },
  {
    title: "Institute model · quote with escaped quotation marks",
    known: ["Q7", "Q8"],
    text: "A digital shadow has an automated data flow only from the physical object to the digital one [Q8, S. 14], while a digital twin is synchronized with its physical counterpart [Q7, S. 9].",
    block: String.raw`root = Panel([cmp, s1, s2, next])
cmp = Compare(["Digital Twin", "Digital Shadow"], [r1])
r1 = CompareRow("Datenfluss", ["Synchronisiert (bidirektional/hochgradig) [Q7, S. 9]", "Nur physisch zu digital [Q8, S. 14]"])
s1 = SourceCard("[Q7, S. 9]", "Definiert den Digitalen Zwilling als synchronisierte virtuelle Repräsentation.", "\"The so-called \"digital twin\" is a virtual representation that is synchronized with its physical counterpart at a specified frequency and fidelity.\"")
s2 = SourceCard("[Q8, S. 14]", "Erklärt den Digital Shadow durch den einseitigen Datenfluss.")
next = FollowUps(["Welche Anwendungen gibt es für Digital Twins?", "Wie unterscheidet sich ein Digital Shadow von einem einfachen Modell?"])`,
  },
  {
    title:
      "Local model (Qwen3-4B) · small talk with an invented source: the card is dropped",
    known: [],
    text: "Ich kann dir helfen, Fragen zu beantworten, basierend auf deiner Bibliothek sowie auf allgemeinem Wissen.",
    block: String.raw`root = Panel([
  SourceCard("[Q1, S. 12]", "Ich kann Fragen beantworten, basierend auf deiner Bibliothek und allgemeinem Wissen."),
  FollowUps(["Wie genau funktioniert das V-Modell?", "Wie unterscheidet sich Scrum von anderen Ansätzen?"])
])`,
  },
  {
    title: "Broken block · what a syntax error looks like",
    known: ["Q1"],
    text: "A block with an unknown component and a missing argument, to show the status line.",
    block: String.raw`root = Panel([s1, chart, next])
s1 = SourceCard("[Q1, S. 3]")
chart = BarChart(["a", "b"], [1, 2])
next = FollowUps(["Und nun?"])`,
  },
];

const NAMES: Record<string, string> = {
  Q1: "Bertsche 2008",
  Q2: "Haberfellner 2019",
  Q3: "INCOSE 2015",
  Q4: "Friedenthal 2014",
  Q5: "Delligatti 2013",
  Q6: "Pohl 2015",
  Q7: "ISO 23247 2021",
  Q8: "Kritzinger 2018",
  Q9: "Anderson 2010",
};

/** The answer as the browser gets it: handles expanded by the server. */
function asReceived(sample: Sample): string {
  const expander = createSourceRefExpander((handle, page, pages) =>
    sample.known.includes(handle)
      ? `[${NAMES[handle] ?? handle}${page == null ? "" : `, S. ${pages ?? page}`}](/api/ai/sources/demo-${handle}/file${page == null ? "" : `#page=${page}`})`
      : undefined,
  );
  const answer = `${sample.text}\n\n${FENCE}openui\n${sample.block}\n${FENCE}`;
  return expander.push(answer) + expander.flush();
}

/** Opens the source viewer on a link and quote typed in by hand. */
function ViewerTryout() {
  const open = useSourceViewerStore((state) => state.open);
  const [link, setLink] = useState("");
  const [quote, setQuote] = useState("");
  const target = parseSourceLink(link.trim());
  // ?link=…&quote=… in the address fills the form and opens the viewer,
  // so one address reproduces a case.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromAddress = params.get("link") ?? "";
    const quoteFromAddress = params.get("quote") ?? "";
    const parsed = parseSourceLink(fromAddress);
    if (!parsed) return;
    setLink(fromAddress);
    setQuote(quoteFromAddress);
    open({ ...parsed, quote: quoteFromAddress.trim() || undefined });
  }, [open]);
  return (
    <form
      className="mt-3 flex flex-col gap-2 rounded-lg border px-3 py-2.5 text-xs"
      onSubmit={(event) => {
        event.preventDefault();
        if (target) open({ ...target, quote: quote.trim() || undefined });
      }}
    >
      <span className="font-medium">Try the source viewer</span>
      <input
        aria-label="Source link"
        className="rounded-md border bg-transparent px-2 py-1"
        placeholder="/api/ai/sources/<id>/file?project=<library>#page=3"
        value={link}
        onChange={(event) => setLink(event.target.value)}
      />
      <input
        aria-label="Quote"
        className="rounded-md border bg-transparent px-2 py-1"
        placeholder="Quote to mark (optional)"
        value={quote}
        onChange={(event) => setQuote(event.target.value)}
      />
      <button
        type="submit"
        disabled={!target}
        className="w-fit rounded-md border px-2.5 py-1 hover:bg-muted disabled:opacity-50"
      >
        Open
      </button>
    </form>
  );
}

export default function OpenUiPreviewPage() {
  const [asked, setAsked] = useState<string | null>(null);
  return (
    <div className="relative flex h-full">
      <main className="h-full min-w-0 flex-1 overflow-y-auto md:min-w-80">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-4 py-8">
          <header className="text-sm leading-6">
            <h1 className="font-semibold text-base">OpenUI blocks · preview</h1>
            <p className="text-muted-foreground">
              Answers written by real models on 3 December 2026, rendered as in
              the chat. Sources are made up; follow-up buttons only report their
              question here.
            </p>
            {asked ? (
              <p className="mt-2 rounded-lg border px-3 py-2" role="status">
                Would ask: {asked}
              </p>
            ) : null}
            <ViewerTryout />
          </header>
          <OpenUiDebugContext.Provider value={true}>
            <OpenUiAskContext.Provider value={setAsked}>
              {SAMPLES.map((sample) => (
                <section key={sample.title}>
                  <h2 className="mb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">
                    {sample.title}
                  </h2>
                  <AiMarkdown content={asReceived(sample)} />
                </section>
              ))}
            </OpenUiAskContext.Provider>
          </OpenUiDebugContext.Provider>
        </div>
      </main>
      <SourceViewer />
    </div>
  );
}
