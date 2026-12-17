import { z } from "zod";
import { channelSchema } from "./campaign";

/** A factual statement inside generated copy, tied to evidence chunk IDs. */
export const claimSchema = z.object({
  text: z.string().min(1).max(300),
  citations: z.array(z.string().min(1)).max(6),
});
export type Claim = z.infer<typeof claimSchema>;

export const emailCopySchema = z.object({
  channel: z.literal("email"),
  subject: z.string().min(1).max(200),
  preheader: z.string().max(200),
  headline: z.string().min(1).max(200),
  body: z.string().min(1).max(1500),
  cta: z.string().max(60),
});
export const instagramCopySchema = z.object({
  channel: z.literal("instagram"),
  caption: z.string().min(1).max(2200),
  hashtags: z.array(z.string().max(40)).max(8),
  altText: z.string().max(300),
  cta: z.string().max(60),
});
export const pushCopySchema = z.object({
  channel: z.literal("push"),
  title: z.string().min(1).max(80),
  body: z.string().min(1).max(300),
  cta: z.string().max(40),
});

export const channelCopySchema = z.discriminatedUnion("channel", [
  emailCopySchema,
  instagramCopySchema,
  pushCopySchema,
]);
export type EmailCopy = z.infer<typeof emailCopySchema>;
export type InstagramCopy = z.infer<typeof instagramCopySchema>;
export type PushCopy = z.infer<typeof pushCopySchema>;
export type ChannelCopy = z.infer<typeof channelCopySchema>;

/** Copywriter LLM output contract (validated in layer 1). */
export const draftVariantSchema = z.object({
  copy: channelCopySchema,
  claims: z.array(claimSchema).max(10),
});
export const copywriterOutputSchema = z.object({
  variants: z.array(draftVariantSchema).min(1).max(3),
});
export type DraftVariant = z.infer<typeof draftVariantSchema>;
export type CopywriterOutput = z.infer<typeof copywriterOutputSchema>;

/** Returns every human-readable text field of a copy, for rule checks. */
export function copyText(copy: ChannelCopy): string {
  switch (copy.channel) {
    case "email":
      return [copy.subject, copy.preheader, copy.headline, copy.body, copy.cta].join("\n");
    case "instagram":
      return [copy.caption, copy.hashtags.join(" "), copy.cta].join("\n");
    case "push":
      return [copy.title, copy.body, copy.cta].join("\n");
  }
}

export const channelFromCopy = (copy: ChannelCopy) => channelSchema.parse(copy.channel);
