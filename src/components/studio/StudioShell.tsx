"use client";

import { Menu } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  useCampaignChatViewModel,
  type CampaignChatViewModel,
} from "@/features/campaign-chat/useCampaignChatViewModel";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Composer } from "./Composer";
import { ConversationList } from "./ConversationList";
import { EmptyState, ErrorState, LoadingState } from "./EmptyState";
import { MessageStream } from "./MessageStream";
import { ModeBadge } from "./StatusBadge";

/** View root: binds the chat ViewModel to layout. Contains no data fetching or rules. */
export function StudioShell() {
  const vm = useCampaignChatViewModel();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const mainRef = useAutoScroll(vm.streamItems.length);
  const sidebar = (
    <ConversationList
      runs={vm.runs}
      loading={vm.runsLoading}
      selectedRunId={vm.selectedRunId}
      onSelect={(id) => {
        vm.actions.selectRun(id);
        setDrawerOpen(false);
      }}
      onNew={() => {
        vm.actions.newCampaign();
        setDrawerOpen(false);
      }}
    />
  );
  return (
    <div className="flex h-dvh">
      <aside className="hidden w-72 shrink-0 border-r border-border md:block">{sidebar}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-border px-4 py-2">
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden"
                aria-label="Open conversations"
              >
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent>
              <SheetTitle className="sr-only">Conversations</SheetTitle>
              <SheetDescription className="sr-only">Campaign runs</SheetDescription>
              <div className="pt-10">{sidebar}</div>
            </SheetContent>
          </Sheet>
          <h1 className="text-base font-semibold">Campaign Agent Studio</h1>
          {vm.info && <ModeBadge mode={vm.info.providerMode} model={vm.info.model} />}
        </header>
        <main ref={mainRef} className="flex-1 overflow-y-auto px-4 py-4">
          <div className="mx-auto max-w-4xl">
            <MainPanel vm={vm} />
          </div>
        </main>
        <div className="border-t border-border px-4 py-3">
          <div className="mx-auto max-w-4xl">
            <p className="sr-only" aria-live="polite" role="status">
              {vm.liveStatus}
            </p>
            {vm.error && <ErrorState message={vm.error} />}
            <Composer
              state={vm.composer}
              dispatch={vm.dispatch}
              working={vm.isWorking}
              onSubmit={vm.actions.submit}
              onStop={vm.actions.stop}
            />
            <Footer />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Keep the newest agent step in view as the stream grows (respects reduced motion via CSS). */
function useAutoScroll(itemCount: number) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" });
  }, [itemCount]);
  return ref;
}

function MainPanel({ vm }: { vm: CampaignChatViewModel }) {
  if (vm.selectedRunId === null) return <EmptyState />;
  if (vm.detailLoading) return <LoadingState />;
  if (vm.detailError || !vm.detail) {
    return (
      <ErrorState
        message={vm.detailError?.message ?? "Run not found."}
        onRetry={vm.actions.newCampaign}
      />
    );
  }
  return (
    <MessageStream
      detail={vm.detail}
      items={vm.streamItems}
      deciding={vm.deciding}
      onApprove={vm.actions.approve}
      onReject={vm.actions.reject}
      onRegenerate={vm.actions.regenerate}
    />
  );
}

function Footer() {
  return (
    <footer className="mt-2 text-center text-[11px] text-muted-foreground">
      Unofficial concept prototype for assessment purposes. Not affiliated with or endorsed by
      Apple. Copy is AI-generated and must be reviewed by a human. No personal data is collected.
    </footer>
  );
}
