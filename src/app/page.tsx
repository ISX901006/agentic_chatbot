import { StudioShell } from "@/components/studio/StudioShell";

// The ViewModel uses the default HTTP API client (src/lib/api-client.ts).
// Tests inject a fake client through ApiClientProvider instead.
export default function Home() {
  return <StudioShell />;
}
