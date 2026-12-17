import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// RTL auto-cleanup needs vitest globals; we keep globals off and clean up explicitly.
afterEach(async () => {
  if (typeof document !== "undefined") {
    const { cleanup } = await import("@testing-library/react");
    cleanup();
  }
});
