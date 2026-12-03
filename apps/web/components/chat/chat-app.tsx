"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpIcon,
  Building2Icon,
  BookmarkPlusIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  FolderIcon,
  FolderOpenIcon,
  LibraryBigIcon,
  Loader2Icon,
  MonitorIcon,
  MoonIcon,
  MoreHorizontalIcon,
  PanelLeftIcon,
  PencilIcon,
  ShieldCheckIcon,
  SquareIcon,
  SquarePenIcon,
  SunIcon,
  Trash2Icon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { SiClaude, SiGithub } from "@icons-pack/react-simple-icons";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { TooltipIconButton } from "@/components/ui/tooltip-icon-button";
import { ClaudeAccountMenu } from "@/components/account/claude-account-menu";
import { MyWikiLogo } from "@/components/brand/mywiki-logo";
import { DirectoryBrowserModal } from "@/components/project/directory-browser-modal";
import { RenameKbDialog } from "@/components/project/rename-kb-dialog";
import type { KnownKb } from "@/lib/project/kb-registry";
import { useAiStore } from "@/stores/ai-store";
import { openSourceLink } from "@/stores/source-viewer-store";
import type {
  AiConversationSummary,
  AiMessage,
  AiModelOption,
  AiPlanUsage,
  ModelProvider,
} from "@/lib/ai/types";
import {
  DEFAULT_TAGLINE_TAIL,
  findModelOption,
  modelProvider,
} from "@/lib/ai/types";
import { fetchProjectTagline } from "@/lib/ai/ai-client";
import { basename } from "@/lib/project/path-utils";
import packageJson from "@/package.json";
import { AiMarkdown } from "./markdown";
import { SourceViewer } from "./source-viewer";
import { SourcesDialog } from "./sources-dialog";

// "vor 3 Std." style relative timestamps would need i18n — a compact
// absolute date is unambiguous in any language.
function formatConversationDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay
    ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** Copy + keep-as-note, shown under every completed assistant answer. */
function AnswerActions({ message }: { message: AiMessage }) {
  const keepAnswerAsNote = useAiStore((state) => state.keepAnswerAsNote);
  const [copied, setCopied] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [kept, setKept] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleKeep = async () => {
    setKeeping(true);
    try {
      await keepAnswerAsNote(message);
      setKept(true);
      toast.success("Saved to your knowledge base", {
        description: "The answer is now an indexed research note.",
      });
    } catch (error) {
      toast.error("Could not save note", {
        description: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setKeeping(false);
    }
  };

  return (
    <div className="mt-2 flex items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
      <TooltipIconButton
        tooltip={copied ? "Copied" : "Copy as markdown"}
        onClick={() => void handleCopy()}
      >
        {copied ? (
          <CheckIcon className="size-3.5 text-green-600" />
        ) : (
          <CopyIcon className="size-3.5" />
        )}
      </TooltipIconButton>
      <TooltipIconButton
        tooltip={
          kept ? "Saved as note" : "Keep in knowledge base (saves as a note)"
        }
        onClick={() => void handleKeep()}
        disabled={keeping || kept}
      >
        {kept ? (
          <CheckIcon className="size-3.5 text-green-600" />
        ) : keeping ? (
          <Loader2Icon className="size-3.5 animate-spin" />
        ) : (
          <BookmarkPlusIcon className="size-3.5" />
        )}
      </TooltipIconButton>
    </div>
  );
}

// "in 2h 44m" / "in 44m" — a short countdown to a reset timestamp, matching
// the Claude app's own usage view rather than a full date/time.
function formatResetCountdown(resetsAt: string | null): string | null {
  if (!resetsAt) return null;
  const ms = new Date(resetsAt).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  if (ms <= 0) return "shortly";
  const totalMinutes = Math.round(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `in ${minutes}m`;
  if (minutes === 0) return `in ${hours}h`;
  return `in ${hours}h ${minutes}m`;
}

// "Wed 21:00" — the weekly window resets days out, so an absolute day+time
// is more useful than a countdown.
function formatResetDayTime(resetsAt: string | null): string | null {
  if (!resetsAt) return null;
  const date = new Date(resetsAt);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function UsageRows({ planUsage }: { planUsage: AiPlanUsage | null }) {
  if (!planUsage || (!planUsage.fiveHour && !planUsage.sevenDay)) {
    return (
      <div className="px-2 py-1.5 text-muted-foreground text-xs">
        {planUsage
          ? "Plan usage limits aren't available for this account."
          : "Usage appears here after your first message."}
      </div>
    );
  }

  const rows = [
    planUsage.fiveHour
      ? {
          label: "Session",
          percent: planUsage.fiveHour.utilization,
          reset: formatResetCountdown(planUsage.fiveHour.resetsAt),
        }
      : null,
    planUsage.sevenDay
      ? {
          label: "Week",
          percent: planUsage.sevenDay.utilization,
          reset: formatResetDayTime(planUsage.sevenDay.resetsAt),
        }
      : null,
  ].filter((row): row is NonNullable<typeof row> => row !== null);

  return (
    <div className="grid gap-2 px-2 py-1.5">
      {rows.map((row) => {
        const clamped = Math.min(100, Math.max(0, Math.round(row.percent)));
        return (
          <div key={row.label} className="grid gap-1">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span>{row.label}</span>
              <span className="text-muted-foreground">
                {clamped}%{row.reset ? ` · resets ${row.reset}` : ""}
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-border">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${clamped}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Rotating status words shown while a turn is running but no assistant text
// has appeared yet — tool-call-heavy turns (searching the knowledge base,
// reading sources) can easily run 20-30s before the first visible token.
const THINKING_WORDS = [
  "Thinking",
  "Searching",
  "Reading",
  "Cross-referencing",
  "Synthesizing",
  "Considering",
];

function ThinkingIndicator() {
  const [wordIndex, setWordIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setWordIndex((index) => (index + 1) % THINKING_WORDS.length);
    }, 1800);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex items-center gap-2 text-muted-foreground text-sm">
      <Loader2Icon className="size-3.5 animate-spin" />
      {THINKING_WORDS[wordIndex]}…
    </div>
  );
}

/** Who answers: Claude's own mark, or a neutral building for the institute. */
function ProviderIcon({ provider }: { provider: ModelProvider }) {
  return provider === "claude" ? (
    // Claude's brand color — the surrounding text stays muted, but the logo
    // itself shouldn't inherit that and go monochrome.
    <SiClaude className="size-3.5 shrink-0" color="#D97757" />
  ) : (
    <Building2Icon className="size-3.5 shrink-0" />
  );
}

const PROVIDER_GROUPS: Array<{ provider: ModelProvider; label: string }> = [
  { provider: "institute", label: "Institute · answers stay in-house" },
  { provider: "claude", label: "Claude · cloud" },
];

/**
 * Which model answers the next message: the institute's own LLM or one of
 * the Claude models — the composer's counterpart to Claude Code's /model.
 * Switching mid-conversation is fine in either direction: Claude's session
 * is reconfigured in place, and turns it missed are handed over as history.
 *
 * Grouped by provider, because the choice is not only about capability: it
 * decides whether the question and the library excerpts leave the
 * institute. That boundary has to be visible where the choice is made.
 */
function ModelPicker({ disabled }: { disabled?: boolean }) {
  const models = useAiStore((state) => state.models);
  const selectedModel = useAiStore((state) => state.selectedModel);
  const selectModel = useAiStore((state) => state.selectModel);

  const active = findModelOption(models, selectedModel);
  const activeProvider = active?.provider ?? modelProvider(selectedModel);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          // Muted and small on purpose: it sits in the composer's footer,
          // not as a primary action competing with Send.
          className="-ml-1.5 h-7 gap-1.5 px-2 text-muted-foreground text-xs hover:text-foreground"
          disabled={disabled}
          title="Choose the model that answers"
        >
          <ProviderIcon provider={activeProvider} />
          {/* Falling back to the raw identifier keeps a model the list
              doesn't know about (older conversation, plan change) visible
              instead of showing a blank picker. */}
          {active?.displayName ?? selectedModel}
          <ChevronDownIcon className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {PROVIDER_GROUPS.map(({ provider, label }, groupIndex) => {
          const rows = models.filter(
            (model) =>
              (model.provider ?? modelProvider(model.value)) === provider,
          );
          if (rows.length === 0) return null;
          return (
            <div key={provider}>
              {groupIndex > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuLabel className="flex items-center gap-1.5 text-muted-foreground text-xs">
                <ProviderIcon provider={provider} />
                {label}
              </DropdownMenuLabel>
              {rows.map((model) => renderRow(model))}
            </div>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  function renderRow(model: AiModelOption) {
    const isActive = model.value === active?.value;
    return (
      <DropdownMenuItem
        key={model.value}
        className="flex items-start gap-2"
        onSelect={() => selectModel(model.value)}
      >
        <CheckIcon
          className={`mt-0.5 size-3.5 shrink-0 ${isActive ? "" : "invisible"}`}
        />
        <div className="min-w-0 flex-1">
          <div className={`text-sm ${isActive ? "font-medium" : ""}`}>
            {model.displayName}
            {/* Only in the menu, not on the trigger: the footer button
                      should read "Sonnet", not repeat the recommendation on
                      every screen. */}
            {model.recommended ? (
              <span className="ml-1 font-normal text-muted-foreground">
                (recommended)
              </span>
            ) : null}
          </div>
          <div className="text-muted-foreground text-xs">
            {model.description}
          </div>
        </div>
      </DropdownMenuItem>
    );
  }
}

const SIDEBAR_KEY = "mywiki-chats-sidebar";

/**
 * The knowledge base's chats, the way ChatGPT and Claude show theirs: a
 * list down the left, newest first, the open one marked, a new one on top.
 *
 * Replaces a "History" dropdown that held the same list. The dropdown
 * worked, but a list hidden behind a clock icon was read as there being
 * no list at all — and switching knowledge bases then looked like the
 * chats had gone. They never had: every chat lives inside its knowledge
 * base's folder, and this is the base's own list.
 */
function ChatSidebar({
  open,
  conversations,
  activeId,
  canStartNew,
  busy,
  onNew,
  onToggle,
  onSwitch,
  onDelete,
}: {
  open: boolean;
  conversations: AiConversationSummary[];
  activeId: string | undefined;
  canStartNew: boolean;
  busy: boolean;
  onNew: () => void;
  onToggle: () => void;
  onSwitch: (id: string) => void;
  onDelete: (id: string, title: string) => void;
}) {
  if (!open) return null;
  return (
    // Overlays the chat on narrow windows, sits beside it from md up — a
    // 16rem column would leave a phone-width window no room to read.
    <aside className="absolute inset-y-0 left-0 z-20 flex w-64 shrink-0 flex-col border-r bg-background shadow-lg md:static md:bg-muted/30 md:shadow-none">
      <div className="flex items-center gap-1 p-2">
        <Button
          variant="outline"
          size="sm"
          className="min-w-0 flex-1 justify-start gap-2"
          onClick={onNew}
          disabled={!canStartNew || busy}
        >
          <SquarePenIcon className="size-4" />
          New chat
        </Button>
        <TooltipIconButton tooltip="Hide chats" onClick={onToggle}>
          <PanelLeftIcon className="size-4" />
        </TooltipIconButton>
      </div>
      <div className="px-3 pb-1 text-muted-foreground text-xs">Chats</div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {conversations.length === 0 ? (
          <p className="px-2 py-3 text-muted-foreground text-xs">
            Chats appear here once you ask something.
          </p>
        ) : (
          conversations.map((entry) => {
            const title = entry.title ?? "Untitled conversation";
            const isActive = entry.id === activeId;
            return (
              <div
                key={entry.id}
                className={`group/item flex items-start rounded-md ${
                  isActive ? "bg-muted" : "hover:bg-muted/60"
                }`}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 px-2 py-1.5 text-left"
                  onClick={() => {
                    if (!isActive) onSwitch(entry.id);
                  }}
                  disabled={busy}
                >
                  <div
                    className={`truncate text-sm ${isActive ? "font-medium" : ""}`}
                  >
                    {title}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {formatConversationDate(entry.updatedAt)} ·{" "}
                    {Math.ceil(entry.messageCount / 2)} question
                    {entry.messageCount > 2 ? "s" : ""}
                  </div>
                </button>
                <button
                  type="button"
                  className="mt-1.5 mr-1 rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover/item:opacity-100"
                  title="Delete chat"
                  onClick={() => onDelete(entry.id, title)}
                  disabled={busy}
                >
                  <Trash2Icon className="size-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

/**
 * Quiet link to the project's source, parked in the bottom-left corner.
 *
 * The URL comes from package.json's `repository` field rather than a literal,
 * so a fork or a rename can't leave this pointing at the wrong repo. The
 * composer above reserves room for it (see the pb-12 wrapper), which is why
 * this can be absolutely positioned without ever landing on the input.
 */
function RepoLink() {
  return (
    <a
      href={packageJson.repository.url}
      target="_blank"
      rel="noopener noreferrer"
      title="myWiki on GitHub"
      className="absolute bottom-3 left-3 text-muted-foreground transition-colors hover:text-foreground"
    >
      {/* Without an explicit currentColor the pack paints its brand colour.
          size-8 matches the myWiki mark in the header's corner. */}
      <SiGithub className="size-8" color="currentColor" />
      <span className="sr-only">myWiki on GitHub</span>
    </a>
  );
}

function Composer({
  draft,
  onDraftChange,
  onSend,
  onStop,
  sending,
  autoFocus,
}: {
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  sending: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-background shadow-sm transition-shadow focus-within:shadow-md">
      <Textarea
        className="max-h-48 min-h-14 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0"
        placeholder="Ask your wiki anything…"
        value={draft}
        autoFocus={autoFocus}
        onChange={(event) => onDraftChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            onSend();
          }
        }}
      />
      <div className="flex items-center justify-between px-3 pb-2.5">
        <div className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-xs">
          {/* The provider mark lives inside the picker now: a fixed Claude
              logo here sat next to "gemma-4-31B-it" and claimed the wrong
              answerer. Disabled mid-turn: the running turn is already committed to a
              model, so offering the switch there would be a lie. */}
          <ModelPicker disabled={sending} />
        </div>
        {sending ? (
          // While a turn runs, the send button becomes the stop button —
          // aborts the turn (keeping any partial answer), never the session.
          <Button
            size="icon"
            variant="outline"
            className="size-8 rounded-full"
            onClick={onStop}
            title="Stop this answer"
          >
            <SquareIcon className="size-3.5 fill-current" />
          </Button>
        ) : (
          <Button
            size="icon"
            className="size-8 rounded-full"
            onClick={onSend}
            disabled={!draft.trim()}
            title="Send"
          >
            <ArrowUpIcon className="size-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

async function switchWikiFolder(path: string): Promise<void> {
  const res = await fetch("/api/project/set", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      error?: string;
    };
    throw new Error(data.message ?? data.error ?? `HTTP ${res.status}`);
  }
  window.location.reload();
}

async function forgetKb(path: string): Promise<void> {
  try {
    const res = await fetch("/api/project/forget", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    window.location.reload();
  } catch (error) {
    toast.error(
      error instanceof Error ? error.message : "Failed to remove entry",
    );
  }
}

interface ChatAppProps {
  current: string;
  currentName: string | null;
  recent: KnownKb[];
}

export function ChatApp({ current, currentName, recent }: ChatAppProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState("");
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const otherKbs = recent.filter((kb) => kb.path !== current);
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Open by default; a closed sidebar is remembered per browser. Read in
  // an effect, not in the initializer: the server renders it open, and a
  // different first client render would be a hydration mismatch.
  const [sidebarOpen, setSidebarOpen] = useState(true);
  useEffect(() => {
    try {
      setSidebarOpen(localStorage.getItem(SIDEBAR_KEY) !== "closed");
    } catch {
      // Blocked storage: stays open, which is the default anyway.
    }
  }, []);
  const toggleSidebar = () => {
    const next = !sidebarOpen;
    setSidebarOpen(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? "open" : "closed");
    } catch {
      // Not remembered, still toggled.
    }
  };

  const bindProject = useAiStore((state) => state.bindProject);
  const sources = useAiStore((state) => state.sources);
  const activeConversation = useAiStore((state) => state.activeConversation);
  const error = useAiStore((state) => state.error);
  const actionLoading = useAiStore((state) => state.actionLoading);
  const chatLoading = useAiStore((state) => state.chatLoading);
  const planUsage = useAiStore((state) => state.planUsage);
  const loadSources = useAiStore((state) => state.loadSources);
  const loadConversation = useAiStore((state) => state.loadConversation);
  const loadPlanUsage = useAiStore((state) => state.loadPlanUsage);
  const loadModels = useAiStore((state) => state.loadModels);
  const conversations = useAiStore((state) => state.conversations);
  const loadConversations = useAiStore((state) => state.loadConversations);
  const startNewConversation = useAiStore(
    (state) => state.startNewConversation,
  );
  const switchConversation = useAiStore((state) => state.switchConversation);
  const removeConversation = useAiStore((state) => state.removeConversation);
  const sendMessage = useAiStore((state) => state.sendMessage);
  const stopTurn = useAiStore((state) => state.stopTurn);
  const compactionNotice = useAiStore((state) => state.compactionNotice);
  const dismissCompactionNotice = useAiStore(
    (state) => state.dismissCompactionNotice,
  );

  const messages = activeConversation?.messages ?? [];
  const hasMessages = messages.length > 0;

  const sourceNameById = new Map(
    sources.map((source) => [source.id, source.originalName]),
  );

  // The indicator stays for the WHOLE turn, not just until the first
  // token: answers arrive in parts (text → tool calls → figure → more
  // text), and after part one there was previously no way to tell "still
  // working" from "done" — the turn only ends when chatLoading drops.
  const isTurnRunning = chatLoading;

  useEffect(() => {
    // Before anything reads the remembered chat: its key is the knowledge base.
    bindProject(current);
    void Promise.all([
      loadSources(),
      loadConversation(),
      loadPlanUsage(),
      loadConversations(),
      // Slow on a cold server (spawns the CLI to ask what the plan allows),
      // so it rides along with the rest of the mount rather than blocking
      // the picker's first paint — the built-in list covers the gap.
      loadModels(),
    ]);
  }, [
    bindProject,
    current,
    loadConversation,
    loadConversations,
    loadModels,
    loadPlanUsage,
    loadSources,
  ]);

  // The subtitle's closing clause, written by the AI from the library's own
  // titles. Fetched only while the empty state is on screen and only once per
  // source set (the route caches on the same key), because it costs a real —
  // if cheap — model turn and is pure decoration: until it arrives, and
  // whenever it can't be produced, DEFAULT_TAGLINE_TAIL stands in.
  const [tagline, setTagline] = useState<string | null>(null);
  const sourceKey = sources
    .map((source) => source.id)
    .sort()
    .join("|");

  useEffect(() => {
    if (hasMessages || !sourceKey) return;
    let cancelled = false;
    void fetchProjectTagline().then((tail) => {
      if (!cancelled) setTagline(tail);
    });
    return () => {
      cancelled = true;
    };
  }, [hasMessages, sourceKey]);

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  // Follow the conversation by scrolling ONLY the message list — never
  // scrollIntoView, which also scrolls every scrollable ancestor (including
  // the page itself) and was what let the view travel past the composer.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [activeConversation?.messages, chatLoading]);

  useEffect(() => {
    if (!compactionNotice) return;
    const { preTokens, postTokens } = compactionNotice;
    const detail =
      typeof preTokens === "number" && typeof postTokens === "number"
        ? `${preTokens.toLocaleString()} → ${postTokens.toLocaleString()} tokens`
        : undefined;
    toast.info("Conversation history was compacted to stay in context", {
      description: detail,
    });
    dismissCompactionNotice();
  }, [compactionNotice, dismissCompactionNotice]);

  const handleSend = () => {
    const message = draft.trim();
    if (!message || chatLoading) return;
    setDraft("");
    void sendMessage(message).catch(() => {
      // Store already captures the error.
    });
  };

  // Non-destructive: the current conversation stays in history.
  const handleNewChat = async () => {
    if (!hasMessages) return;
    try {
      await startNewConversation();
    } catch {
      // Store already captures the error.
    }
  };

  const handleDeleteConversation = async (
    conversationId: string,
    title: string,
  ) => {
    const confirmed = window.confirm(`Delete "${title}" from history?`);
    if (!confirmed) return;
    try {
      await removeConversation(conversationId);
    } catch {
      // Store already captures the error.
    }
  };

  const composer = (
    <Composer
      draft={draft}
      onDraftChange={setDraft}
      onSend={handleSend}
      onStop={() => void stopTurn()}
      sending={chatLoading}
      autoFocus
    />
  );

  return (
    <div className="relative flex h-full flex-col bg-background">
      {/* h-14, not h-12: the 32px mark needs the room. Same size as the
          repo mark in the bottom-left corner, so the two corners match. */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b px-3">
        <div className="flex items-center gap-2.5">
          <MyWikiLogo className="size-8 shrink-0" />
          {/* The two labels keep their own baseline row, so adding the mark
              above doesn't push the folder name off the wordmark's baseline. */}
          <div className="flex items-baseline gap-2">
            <span className="font-semibold text-sm">myWiki</span>
            <span className="text-muted-foreground text-xs">
              {currentName ?? basename(current)}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          {/* With the sidebar open, both of these sit at its top; here they
              only cover the collapsed case. The toggle lives among the
              actions rather than beside the logo: next to the mark, its
              panel glyph read as a second logo. */}
          {!sidebarOpen ? (
            <>
              <TooltipIconButton tooltip="Show chats" onClick={toggleSidebar}>
                <PanelLeftIcon className="size-4" />
              </TooltipIconButton>
              <TooltipIconButton
                tooltip="New chat"
                onClick={() => void handleNewChat()}
                disabled={!hasMessages || actionLoading || chatLoading}
              >
                <SquarePenIcon className="size-4" />
              </TooltipIconButton>
            </>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={() => setSourcesOpen(true)}
          >
            <LibraryBigIcon className="size-4" />
            Sources
            {sources.length > 0 ? (
              <span className="rounded-full bg-muted px-1.5 text-muted-foreground text-xs tabular-nums">
                {sources.length}
              </span>
            ) : null}
          </Button>
          {mounted && (
            <TooltipIconButton
              tooltip={
                theme === "system"
                  ? "System theme"
                  : theme === "light"
                    ? "Light mode"
                    : "Dark mode"
              }
              onClick={() => {
                if (theme === "system") setTheme("light");
                else if (theme === "light") setTheme("dark");
                else setTheme("system");
              }}
            >
              {theme === "system" ? (
                <MonitorIcon className="size-4" />
              ) : theme === "light" ? (
                <SunIcon className="size-4" />
              ) : (
                <MoonIcon className="size-4" />
              )}
            </TooltipIconButton>
          )}
          <ClaudeAccountMenu />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8">
                <MoreHorizontalIcon className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="text-xs">Usage</DropdownMenuLabel>
              <UsageRows planUsage={planUsage} />
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate">
                  {currentName ?? basename(current)}
                </span>
                <span className="truncate font-mono font-normal text-muted-foreground text-xs">
                  {current}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => setRenameOpen(true)}>
                <PencilIcon className="mr-2 size-4" />
                Rename knowledge base…
              </DropdownMenuItem>
              {otherKbs.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-muted-foreground text-xs">
                    Switch knowledge base
                  </DropdownMenuLabel>
                  {otherKbs.map((kb) => (
                    <DropdownMenuItem
                      key={kb.path}
                      className="group"
                      onSelect={() =>
                        void switchWikiFolder(kb.path).catch((error) =>
                          toast.error(
                            error instanceof Error
                              ? error.message
                              : "Failed to switch folder",
                          ),
                        )
                      }
                    >
                      <FolderIcon className="mr-2 size-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{kb.name}</span>
                      <span className="ml-2 shrink-0 text-muted-foreground text-xs tabular-nums group-hover:hidden">
                        {kb.sourceCount > 0
                          ? `${kb.sourceCount} ${kb.sourceCount === 1 ? "source" : "sources"}`
                          : "empty"}
                      </span>
                      <button
                        title="Remove from this list (folder stays untouched)"
                        className="ml-2 hidden shrink-0 text-muted-foreground hover:text-foreground group-hover:block"
                        onClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          void forgetKb(kb.path);
                        }}
                      >
                        <XIcon className="size-4" />
                      </button>
                    </DropdownMenuItem>
                  ))}
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setBrowseOpen(true)}>
                <FolderOpenIcon className="mr-2 size-4" />
                Change knowledge folder…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <ChatSidebar
          open={sidebarOpen}
          onToggle={toggleSidebar}
          conversations={conversations}
          activeId={activeConversation?.id}
          canStartNew={hasMessages}
          busy={actionLoading || chatLoading}
          onNew={() => void handleNewChat()}
          onSwitch={(id) => void switchConversation(id)}
          onDelete={(id, title) => void handleDeleteConversation(id, title)}
        />
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col md:min-w-80">
          {hasMessages ? (
            <>
              <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto">
                <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
                  {messages.map((message) =>
                    message.role === "user" ? (
                      <div
                        key={message.id}
                        className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl bg-muted px-4 py-2.5 text-sm leading-6"
                      >
                        {message.content}
                      </div>
                    ) : (
                      <div key={message.id} className="group max-w-full">
                        {message.content ? (
                          <AiMarkdown content={message.content} />
                        ) : null}
                        {message.error ? (
                          <div className="mt-2 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive text-sm">
                            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
                            <span>{message.error}</span>
                          </div>
                        ) : null}
                        {message.citations && message.citations.length > 0 ? (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {message.citations.map((citation, index) => (
                              <a
                                key={`${citation.sourceId}-${citation.page}-${index}`}
                                href={`/api/ai/sources/${citation.sourceId}/file#page=${citation.page}`}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(event) =>
                                  openSourceLink(event, {
                                    href: `/api/ai/sources/${citation.sourceId}/file#page=${citation.page}`,
                                    quote: citation.quote,
                                  })
                                }
                                title={`Verified quote: "${citation.quote}"`}
                                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                <ShieldCheckIcon className="size-3 text-green-600 dark:text-green-400" />
                                {sourceNameById.get(citation.sourceId) ??
                                  "Unknown source"}
                                {" · p."}
                                {citation.page}
                              </a>
                            ))}
                          </div>
                        ) : null}
                        {message.content && !chatLoading ? (
                          <AnswerActions message={message} />
                        ) : null}
                      </div>
                    ),
                  )}
                  {isTurnRunning ? <ThinkingIndicator /> : null}
                </div>
              </div>
              {/* pb-12 instead of pb-4: the extra strip is what keeps RepoLink
              (32px, 12px off the bottom) out of the composer on narrow
              windows, where the input runs the full width and would
              otherwise sit under the icon. */}
              <div className="shrink-0 px-4 pb-12">
                <div className="mx-auto w-full max-w-3xl">{composer}</div>
              </div>
            </>
          ) : (
            <div className="flex min-h-0 flex-1 items-center justify-center px-4">
              <div className="w-full max-w-2xl space-y-6 pb-24">
                <div className="space-y-1.5 text-center">
                  <h1 className="font-semibold text-2xl tracking-tight">
                    What do you want to know?
                  </h1>
                  <p className="text-muted-foreground text-sm">
                    {sources.length > 0
                      ? `Answers drawn from your ${sources.length} source${sources.length === 1 ? "" : "s"} — ${tagline ?? DEFAULT_TAGLINE_TAIL}`
                      : "Add sources to give myWiki something to know, or just ask away."}
                  </p>
                </div>
                {composer}
              </div>
            </div>
          )}

          <RepoLink />
        </div>
        <SourceViewer />
      </div>

      <SourcesDialog open={sourcesOpen} onOpenChange={setSourcesOpen} />
      <RenameKbDialog
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        path={current}
        currentName={currentName ?? basename(current)}
      />
      <DirectoryBrowserModal
        open={browseOpen}
        onClose={() => setBrowseOpen(false)}
        onSelect={(p) => {
          setBrowseOpen(false);
          void switchWikiFolder(p).catch((error) =>
            toast.error(
              error instanceof Error
                ? error.message
                : "Failed to switch folder",
            ),
          );
        }}
      />
    </div>
  );
}
