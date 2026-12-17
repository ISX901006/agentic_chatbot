import { BookOpen, ChevronDown } from "lucide-react";
import type { Citation } from "@/lib/contracts/plan";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/** Expandable evidence list: chunk title, excerpt, keyword (BM25) and semantic (cosine) scores. */
export function CitationList({
  citations,
  defaultOpen = false,
}: {
  citations: Citation[];
  defaultOpen?: boolean;
}) {
  return (
    <Collapsible defaultOpen={defaultOpen}>
      <CollapsibleTrigger className="group flex items-center gap-1 text-xs font-medium text-accent">
        <BookOpen aria-hidden className="size-3" />
        {citations.length} retrieved source{citations.length === 1 ? "" : "s"}
        <ChevronDown
          aria-hidden
          className="size-3 transition-transform group-data-[state=open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ol className="mt-2 flex flex-col gap-2">
          {citations.map((c) => (
            <li key={c.chunkId} className="rounded-md border border-border p-2 text-xs">
              <p className="font-medium">{c.title}</p>
              <p className="font-mono text-[11px] text-muted-foreground">{c.chunkId}</p>
              <p className="mt-1 text-muted-foreground">{c.excerpt}</p>
              <p className="mt-1 flex flex-wrap gap-3 tabular-nums">
                <span>Keyword (BM25): {c.keywordScore.toFixed(2)}</span>
                <span>
                  Semantic:{" "}
                  {c.semanticScore === null ? "n/a (BM25-only)" : c.semanticScore.toFixed(3)}
                </span>
                <span>Fused (RRF): {c.fusedScore.toFixed(4)}</span>
              </p>
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}
