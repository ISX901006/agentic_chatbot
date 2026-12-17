---
id: channel-playbooks
title: Channel playbooks (email, Instagram, push)
category: channel
source: Self-authored channel rules for this prototype
sourceUrl: https://support.apple.com/en-us/148760
updatedAt: 2026-12-16
verification: "Facts cross-checked against the brief-supplied verified data (Apple Support 148760, MacRumors). Live re-fetch on 2026-12-17 was blocked by the build sandbox network; see docs/decisions/ADR-005."
---

# Channel playbooks

Assumptions: channel guidance is original analysis for this prototype, not platform policy. Hard limits enforced in code (push body 90 characters, email subject 60 characters, Instagram hook line, CTA) are design choices of this prototype.

## Email

Subject line of 60 characters or fewer. A preheader that adds information rather than repeating the subject. One headline, a short body (under 120 words), and exactly one clear call to action. Include product facts with model names when figures differ by model.

## Instagram

The first line of the caption is the hook and must work on its own before the "more" cut-off (keep it under about 125 characters). Up to 5 relevant hashtags. Always provide alt text describing the visual for screen-reader users. Include a call to action.

## Push notification

Body of 90 characters or fewer. One idea per message. Include a call to action. Respect quiet hours and opt-in status; never create fake urgency.

## All channels

Every factual claim must cite a knowledge source. No fake urgency, no fake scarcity, no fake reviews. Disclose that drafts are AI-assisted for internal review.
