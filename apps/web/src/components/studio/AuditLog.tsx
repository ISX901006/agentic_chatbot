import { ChevronDown, ScrollText } from "lucide-react";
import type { AuditEntry } from "@/lib/contracts/run";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/** Accountability: every run event, tool call and decision with actor + timestamp. */
export function AuditLog({ entries }: { entries: AuditEntry[] }) {
  return (
    <Collapsible className="rounded-lg border border-border p-3">
      <CollapsibleTrigger className="group flex w-full items-center gap-2 text-sm font-medium">
        <ScrollText aria-hidden className="size-4 text-muted-foreground" />
        Audit log ({entries.length})
        <ChevronDown
          aria-hidden
          className="ml-auto size-4 transition-transform group-data-[state=open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <table className="mt-2 w-full text-left text-xs">
          <caption className="sr-only">Audit log entries</caption>
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 pr-2 font-medium">
                Time
              </th>
              <th scope="col" className="py-1 pr-2 font-medium">
                Actor
              </th>
              <th scope="col" className="py-1 pr-2 font-medium">
                Action
              </th>
              <th scope="col" className="py-1 font-medium">
                Detail
              </th>
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-t border-border align-top">
                <td className="py-1 pr-2 whitespace-nowrap tabular-nums">
                  <time dateTime={e.createdAt}>
                    {new Date(e.createdAt).toLocaleTimeString("en-SG")}
                  </time>
                </td>
                <td className="py-1 pr-2">{e.actor}</td>
                <td className="py-1 pr-2 font-mono">{e.action}</td>
                <td className="py-1 break-words">{e.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CollapsibleContent>
    </Collapsible>
  );
}
