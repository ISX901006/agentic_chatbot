import { MessageSquarePlus } from "lucide-react";
import type { RunSummary } from "@/lib/contracts/run";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./StatusBadge";

interface Props {
  runs: RunSummary[];
  loading: boolean;
  selectedRunId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}

/** Sidebar list: each conversation is one campaign run. */
export function ConversationList({ runs, loading, selectedRunId, onSelect, onNew }: Props) {
  return (
    <nav aria-label="Campaign conversations" className="flex h-full min-h-0 flex-col gap-3 p-3">
      <Button onClick={onNew} className="w-full justify-start">
        <MessageSquarePlus aria-hidden /> New campaign
      </Button>
      <h2 className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        Conversations
      </h2>
      {loading && <p className="px-1 text-sm text-muted-foreground">Loading...</p>}
      {!loading && runs.length === 0 && (
        <p className="px-1 text-sm text-muted-foreground">
          No campaigns yet. Start one from the composer.
        </p>
      )}
      <ul
        data-testid="conversation-scroll"
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain"
      >
        {runs.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onSelect(r.id)}
              aria-current={r.id === selectedRunId ? "page" : undefined}
              className={cn(
                "flex w-full flex-col gap-1 rounded-lg px-2 py-2 text-left hover:bg-muted",
                r.id === selectedRunId && "bg-accent-soft hover:bg-accent-soft",
              )}
            >
              <span className="line-clamp-2 text-sm">{r.goal}</span>
              <span className="flex items-center gap-2">
                <StatusBadge status={r.status} />
                <time className="text-xs text-muted-foreground" dateTime={r.createdAt}>
                  {new Date(r.createdAt).toLocaleTimeString("en-SG", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
