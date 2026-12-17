import { z } from "zod";

/** Response-side mirrors of the backend copy models (apps/api/app/domain/models.py). */
export const claimSchema = z.object({
  text: z.string(),
  citations: z.array(z.string()),
});
export type Claim = z.infer<typeof claimSchema>;

export const emailCopySchema = z.object({
  channel: z.literal("email"),
  subject: z.string(),
  preheader: z.string(),
  headline: z.string(),
  body: z.string(),
  cta: z.string(),
});
export const instagramCopySchema = z.object({
  channel: z.literal("instagram"),
  caption: z.string(),
  hashtags: z.array(z.string()),
  altText: z.string(),
  cta: z.string(),
});
export const pushCopySchema = z.object({
  channel: z.literal("push"),
  title: z.string(),
  body: z.string(),
  cta: z.string(),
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

/** Request body for a reviewer edit (PUT /api/runs/:id/variants/:variantId). */
export const EDIT_MAX_CHARS = 4000;
export const editVariantInputSchema = z.object({ copy: channelCopySchema });
export type EditVariantInput = z.infer<typeof editVariantInputSchema>;
