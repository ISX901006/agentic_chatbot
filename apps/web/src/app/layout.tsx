import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Campaign Agent Studio",
  description:
    "Agentic AI concept: plan, research, draft and validate cited campaign copy with a human approval gate.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The document never scrolls: the app shell is locked to the dynamic
    // viewport and scrolling happens only inside its regions.
    <html lang="en" className="h-full overflow-hidden overscroll-none antialiased">
      <body className="h-dvh overflow-hidden overscroll-none font-sans">
        <a
          href="#brief"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-background focus:p-2"
        >
          Skip to brief composer
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
