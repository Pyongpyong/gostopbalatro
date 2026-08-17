import type { ElementCardDefinition } from "../types/elementCard";
import elementCardData from "../data/elementCards.json";

const ELEMENT_DEFS: Record<string, ElementCardDefinition> = Object.fromEntries(
  (elementCardData as ElementCardDefinition[]).map((c) => [c.id, c]),
);

export function getElementCardDefinition(cardId: string): ElementCardDefinition | undefined {
  return ELEMENT_DEFS[cardId];
}

export function allElementCardDefinitions(): ElementCardDefinition[] {
  return elementCardData as ElementCardDefinition[];
}
