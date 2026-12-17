// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChannelPreview } from "@/components/studio/ChannelPreview";

describe("ChannelPreview", () => {
  it("renders an email mockup with subject, headline and CTA", () => {
    render(
      <ChannelPreview
        copy={{
          channel: "email",
          subject: "Hello commute",
          preheader: "pre",
          headline: "Head",
          body: "Body",
          cta: "Shop now",
        }}
      />,
    );
    expect(screen.getByRole("figure", { name: "Email preview" })).toBeInTheDocument();
    expect(screen.getByText("Subject: Hello commute")).toBeInTheDocument();
    expect(screen.getByText("Shop now")).toBeInTheDocument();
  });

  it("renders the Instagram hook line separately and normalises hashtags", () => {
    render(
      <ChannelPreview
        copy={{
          channel: "instagram",
          caption: "Hook line!\nMore text",
          hashtags: ["CNY", "#MRT"],
          altText: "Abstract earbuds",
          cta: "Tap the link",
        }}
      />,
    );
    expect(screen.getByText("Hook line!")).toBeInTheDocument();
    expect(screen.getByText("#CNY #MRT")).toBeInTheDocument();
    expect(screen.getByText("Alt text: Abstract earbuds")).toBeInTheDocument();
  });

  it("flags missing Instagram alt text", () => {
    render(
      <ChannelPreview
        copy={{ channel: "instagram", caption: "Hook", hashtags: [], altText: "", cta: "Go" }}
      />,
    );
    expect(screen.getByText("Alt text: (missing)")).toBeInTheDocument();
  });

  it("shows the push character count against the 90-char limit", () => {
    render(<ChannelPreview copy={{ channel: "push", title: "T", body: "12345", cta: "Open" }} />);
    expect(screen.getByRole("figure", { name: "Push notification preview" })).toBeInTheDocument();
    expect(screen.getByText("5/90 chars")).toBeInTheDocument();
  });
});
