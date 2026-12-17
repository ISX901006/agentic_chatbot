# ADR-005: Knowledge base verification when live sources are unreachable

- Status: accepted (2026-12-17)
- Context: the brief asks for knowledge docs researched from official Apple sources
  (preferred) and MacRumors, cross-checked against a supplied list of verified
  AirPods 5 facts. During the build, the sandbox network could not resolve
  `support.apple.com`, `www.apple.com` or `www.macrumors.com` (DNS failure on
  2026-12-17), so live re-fetching was impossible.

## Decision (documented fallback)

- Product facts in `knowledge/airpods5-*.md` and `knowledge/facts.json` are taken
  only from the brief-supplied verified data, which itself cites Apple Support
  148760 and the MacRumors roundup. Nothing beyond that list is stated as fact.
- Each doc carries a `verification` frontmatter field stating this.
- Singapore pricing is not stated anywhere (unverified). Prices are US$ and labelled.
- Non-factual docs (personas, playbooks, seasonal guidance) are original analysis and
  label their assumptions as assumptions.
- No conflicts were found between the existing docs and the supplied facts (no live
  source was available to create one).

## Consequences / follow-up

- Before any real use, re-check every figure in `facts.json` against
  support.apple.com/en-us/148760 and update `updatedAt`.
- The deterministic fact checker reads `facts.json`, so correcting a figure there
  immediately changes what copy is allowed to claim.
