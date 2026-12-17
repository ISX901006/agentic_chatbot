import { Bot, ShieldCheck, UserCheck } from "lucide-react";
import { EarbudsIllustration } from "./Illustration";

/** Designed empty state: what the studio does, in three steps. */
export function EmptyState() {
  return (
    <section
      className="mx-auto flex max-w-xl flex-col items-center gap-4 py-10 text-center"
      aria-labelledby="empty-title"
    >
      <EarbudsIllustration className="size-28 rounded-2xl" />
      <h2 id="empty-title" className="text-xl font-semibold">
        Plan a cited campaign with an agent team
      </h2>
      <p className="text-sm text-muted-foreground">
        Describe a goal. A Planner, Researcher, Copywriter and Brand Guardian draft channel copy
        grounded in a product knowledge base. You approve before anything is published (simulated).
      </p>
      <ul className="grid w-full gap-2 text-left text-sm sm:grid-cols-3">
        <li className="rounded-lg border border-border p-3">
          <Bot aria-hidden className="mb-1 size-4 text-accent" />
          Agents plan, research and draft with citations.
        </li>
        <li className="rounded-lg border border-border p-3">
          <ShieldCheck aria-hidden className="mb-1 size-4 text-accent" />
          Five validation layers check facts and policy.
        </li>
        <li className="rounded-lg border border-border p-3">
          <UserCheck aria-hidden className="mb-1 size-4 text-accent" />
          You approve or reject, with an audit trail.
        </li>
      </ul>
    </section>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="mt-1 underline" onClick={onRetry}>
          Back to new campaign
        </button>
      )}
    </div>
  );
}

export function LoadingState() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading run">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
      ))}
    </div>
  );
}
