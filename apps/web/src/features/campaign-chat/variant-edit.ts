import type { Channel } from "@/lib/contracts/campaign";
import { type ChannelCopy, EDIT_MAX_CHARS } from "@/lib/contracts/copy";

/**
 * Pure state for the reviewer's inline copy editor. The editable text is the
 * main copy of each channel (email body, Instagram caption, push body) plus the
 * email subject line; every other field is kept as generated. Compliance is
 * decided on the server, which re-runs the deterministic checks on save.
 */
export interface EditDraft {
  subject: string | null;
  text: string;
}

export const EDIT_TEXT_LABEL: Record<Channel, string> = {
  email: "Email body",
  instagram: "Instagram caption",
  push: "Push notification body",
};

export function draftFromCopy(copy: ChannelCopy): EditDraft {
  switch (copy.channel) {
    case "email":
      return { subject: copy.subject, text: copy.body };
    case "instagram":
      return { subject: null, text: copy.caption };
    case "push":
      return { subject: null, text: copy.body };
  }
}

export function applyDraft(copy: ChannelCopy, draft: EditDraft): ChannelCopy {
  switch (copy.channel) {
    case "email":
      return { ...copy, subject: draft.subject ?? copy.subject, body: draft.text };
    case "instagram":
      return { ...copy, caption: draft.text };
    case "push":
      return { ...copy, body: draft.text };
  }
}

export function isDraftChanged(copy: ChannelCopy, draft: EditDraft): boolean {
  const original = draftFromCopy(copy);
  return original.text !== draft.text || original.subject !== draft.subject;
}

/** Input checks only (empty / too long); policy checks run on the server. */
export function draftError(draft: EditDraft): string | null {
  if (!draft.text.trim()) return "The copy cannot be empty.";
  if (draft.subject !== null && !draft.subject.trim()) return "The subject line cannot be empty.";
  if (draft.text.length + (draft.subject?.length ?? 0) > EDIT_MAX_CHARS)
    return `Keep the edit under ${EDIT_MAX_CHARS} characters.`;
  return null;
}
