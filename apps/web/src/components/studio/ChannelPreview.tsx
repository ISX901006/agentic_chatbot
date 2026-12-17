import { Bell, Heart, Mail, MessageCircle } from "lucide-react";
import type { ChannelCopy, EmailCopy, InstagramCopy, PushCopy } from "@/lib/contracts/copy";
import { EarbudsIllustration } from "./Illustration";

/** Renders copy inside a lightweight mockup of the channel it was written for. */
export function ChannelPreview({ copy }: { copy: ChannelCopy }) {
  switch (copy.channel) {
    case "email":
      return <EmailPreview copy={copy} />;
    case "instagram":
      return <InstagramPreview copy={copy} />;
    case "push":
      return <PushPreview copy={copy} />;
  }
}

function EmailPreview({ copy }: { copy: EmailCopy }) {
  return (
    <figure aria-label="Email preview" className="overflow-hidden rounded-lg border border-border">
      <div className="border-b border-border bg-muted px-3 py-2 text-xs">
        <p className="flex items-center gap-1 text-muted-foreground">
          <Mail aria-hidden className="size-3" /> From: Your brand (concept)
        </p>
        <p className="font-semibold text-foreground">Subject: {copy.subject}</p>
        <p className="text-muted-foreground">{copy.preheader}</p>
      </div>
      <div className="flex flex-col gap-2 p-3">
        <EarbudsIllustration className="h-24 w-full rounded-md object-cover" />
        <p className="text-base font-semibold">{copy.headline}</p>
        <p className="text-sm whitespace-pre-line">{copy.body}</p>
        <span className="self-start rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
          {copy.cta}
        </span>
      </div>
    </figure>
  );
}

function InstagramPreview({ copy }: { copy: InstagramCopy }) {
  const [hook, ...rest] = copy.caption.split("\n");
  return (
    <figure
      aria-label="Instagram post preview"
      className="overflow-hidden rounded-lg border border-border"
    >
      <p className="px-3 py-2 text-xs font-semibold">yourbrand.concept</p>
      <EarbudsIllustration className="mx-auto aspect-square w-full max-w-72" />
      <div className="flex gap-3 px-3 pt-2 text-muted-foreground">
        <Heart aria-hidden className="size-4" />
        <MessageCircle aria-hidden className="size-4" />
      </div>
      <figcaption className="flex flex-col gap-1 p-3 text-sm">
        <p>
          <span className="font-semibold">yourbrand.concept</span>{" "}
          <span className="font-medium">{hook}</span>
        </p>
        {rest.length > 0 && <p className="whitespace-pre-line">{rest.join("\n").trim()}</p>}
        <p className="text-accent">
          {copy.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")}
        </p>
        <p className="text-xs text-muted-foreground">CTA: {copy.cta}</p>
        <p className="text-xs text-muted-foreground">Alt text: {copy.altText || "(missing)"}</p>
      </figcaption>
    </figure>
  );
}

function PushPreview({ copy }: { copy: PushCopy }) {
  return (
    <figure
      aria-label="Push notification preview"
      className="h-fit self-start rounded-2xl bg-slate-800 p-3"
    >
      <div className="rounded-xl bg-white/95 p-3 shadow-sm">
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Bell aria-hidden className="size-3" /> YOUR BRAND APP · now
        </p>
        <p className="text-sm font-semibold">{copy.title}</p>
        <p className="text-sm">{copy.body}</p>
        <p className="mt-1 text-xs text-accent">{copy.cta}</p>
      </div>
      <p className="mt-2 text-right text-[11px] text-slate-200 tabular-nums">
        {copy.body.length}/90 chars
      </p>
    </figure>
  );
}
