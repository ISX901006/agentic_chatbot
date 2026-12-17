"use client";

import * as CollapsiblePrimitive from "@radix-ui/react-collapsible";

// Radix Collapsible: manages aria-expanded/aria-controls for disclosure widgets
// (citations, trace JSON, audit log) so we don't hand-roll ARIA wiring.
export const Collapsible = CollapsiblePrimitive.Root;
export const CollapsibleTrigger = CollapsiblePrimitive.Trigger;
export const CollapsibleContent = CollapsiblePrimitive.Content;
