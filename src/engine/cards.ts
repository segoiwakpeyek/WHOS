import { CardSuit } from '../types/game';

export const CARD_SUITS: CardSuit[] = ['spade', 'heart', 'diamond', 'clover'];

export const SUIT_LABELS: Record<CardSuit, string> = {
  spade: 'Spade',
  heart: 'Heart',
  diamond: 'Diamond',
  clover: 'Clover',
};

export const SUIT_FULL_LABELS: Record<CardSuit, string> = {
  spade: 'Spade (Sekop)',
  heart: 'Heart (Hati)',
  diamond: 'Diamond (Wajik)',
  clover: 'Clover (Keriting)',
};

export function randomSuit(): CardSuit {
  return CARD_SUITS[Math.floor(Math.random() * CARD_SUITS.length)];
}

/**
 * Returns a deterministic fake suit different from the target's actual suit
 * when the observer is affected by the Jack's Drunk skill.
 */
export function getDistortedSuit(
  actualSuit: CardSuit,
  round: number,
  viewerSlot: number,
  targetSlot: number
): CardSuit {
  const others = CARD_SUITS.filter((s) => s !== actualSuit);
  const idx = (round * 7 + viewerSlot * 3 + targetSlot) % others.length;
  return others[Math.abs(idx)];
}

const FORBIDDEN_OATH_PATTERNS = [
  /demi\s+(allah|tuhan|yesus|kristus|nabi|rasul|alquran|kitab)/i,
  /sumpah\s+(mati|demi\s+(allah|tuhan))/i,
  /wallahi|billahi|tallahi/i,
  /bersumpah\s+atas\s+nama\s+(tuhan|agama|allah)/i,
];

export function containsForbiddenOath(text: string): boolean {
  return FORBIDDEN_OATH_PATTERNS.some((rx) => rx.test(text));
}
