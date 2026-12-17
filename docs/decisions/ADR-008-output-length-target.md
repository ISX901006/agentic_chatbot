# ADR-008: Output length target (word count) and how the Guardian checks it

- Status: accepted (2026-12-17)

## Context
Marketers need short and long variants of the same brief. A free-text instruction ("keep it
short") cannot be validated, so the length has to be a structured control that the Guardian
can check deterministically, like the other channel rules.

## Decision
- A single-select **Length** control next to Audience and Tone: 50, 100, 150 (default), 250 or
  400 words. It travels in `CampaignControls.wordTarget` (Pydantic `Literal`, Zod
  `z.literal([...])`); any other value is a 422 at the API and a client validation error.
- The target applies to the **email body** and the **Instagram caption**. **Push has no word
  target**: it keeps its 90-character body limit and is never failed for being short.
- Allowed range = target +/- 30%, with the upper bound capped by the channel maximum, whichever
  is smaller: `max = min(floor(1.3 * target), channel_max)`, `min = min(ceil(0.7 * target), max)`.
  Integer arithmetic, no float rounding.
- Channel maximums are **assumptions**, not platform facts: email body 500 words; Instagram
  caption 300 words (a conservative word equivalent of Instagram's 2,200-character caption
  limit). They live in `apps/api/app/domain/compliance/length_rules.py`.
- Out of range is a **hard** layer-3 violation (`length_below_target` / `length_above_target`),
  so it goes back to the Copywriter with the measured count and the allowed range as feedback,
  and the judge cannot override it.
- The Copywriter prompt (bumped to `copywriter/v2`) receives the per-channel range and is told
  the target overrides length guidance in retrieved playbooks.
- Demo Mode meets the target by choosing sentences: cited fact sentences first, then neutral
  filler sentences with no numbers or product claims (`app/providers/mock_length.py`).
- The target is shown in the run summary and written to the `run.created` audit entry and the
  draft/guard step inputs.

## Consequences
- A real model can miss the range; the revision loop (max 2) corrects it or escalates to a
  human, which is the same path as every other hard rule.
- Word counts are whitespace tokens containing a letter or digit; counts can differ slightly
  from a word processor's.
