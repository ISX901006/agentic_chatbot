"use client";

import { StudioShell } from "@/components/studio/StudioShell";
import { ApiClientProvider } from "@/features/api-context";
import { fixtureApiClient } from "@/features/campaign-chat/fixtures/fixture-client";

// Phase 1: UI runs against fixture data in the final API shape.
export default function Home() {
  return (
    <ApiClientProvider client={fixtureApiClient}>
      <StudioShell />
    </ApiClientProvider>
  );
}
