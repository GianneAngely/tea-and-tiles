import type { Tile } from '../engine/tiles';

/**
 * The player's own arrangement of their hand (tile ids, left to right). It lives only on this device:
 * the engine keeps hands sorted, this keeps them where the player put them.
 */

/** Keep the ids still in hand where they were; new tiles join at the right end (sorted), the drawn tile last. */
export function syncOrder(order: number[], hand: Tile[], drawnId: number | null): number[] {
  const inHand = new Set(hand.map((t) => t.id));
  const out = order.filter((id) => inHand.has(id));
  const known = new Set(out);
  const fresh = hand.filter((t) => !known.has(t.id) && t.id !== drawnId).sort((a, b) => a.k - b.k || a.id - b.id);
  out.push(...fresh.map((t) => t.id));
  if (drawnId !== null && inHand.has(drawnId) && !known.has(drawnId)) out.push(drawnId);
  return out;
}

/** Hand sorted by kind (the Sort button and Auto sort). */
export function sortedOrder(hand: Tile[]): number[] {
  return [...hand].sort((a, b) => a.k - b.k || a.id - b.id).map((t) => t.id);
}

/** Move one tile to a new index (0 = left end). */
export function moveTile(order: number[], id: number, to: number): number[] {
  const out = order.filter((x) => x !== id);
  if (out.length === order.length) return order;
  out.splice(Math.max(0, Math.min(out.length, to)), 0, id);
  return out;
}
