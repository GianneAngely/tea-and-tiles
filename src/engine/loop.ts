import {
  hasClaim, resolveClaims, type ClaimChoice, type ClaimOptions, type Game, type HandResult,
  type SelfAction, type SelfOptions,
} from './game';
import type { Meld } from './scoring';
import type { Tile } from './tiles';

export interface Agent {
  self(g: Game, p: number, opts: SelfOptions): Promise<SelfAction> | SelfAction;
  claim(g: Game, p: number, tile: Tile, from: number, opts: ClaimOptions): Promise<ClaimChoice> | ClaimChoice;
  /** Optional: called before each draw from the wall (front, or the back end after a kong), e.g. to draw by hand. */
  draw?(g: Game, p: number, fromBack: boolean): Promise<void> | void;
}

export type GameEvent =
  | { t: 'deal'; dice?: [number, number] }
  | { t: 'flower'; p: number; tile: Tile }
  | { t: 'draw'; p: number; tile: Tile; back: boolean }
  | { t: 'discard'; p: number; tile: Tile }
  | { t: 'claim'; p: number; type: 'chow' | 'pung' | 'kong'; meld: Meld; from: number }
  | { t: 'kong'; p: number; meld: Meld; added: boolean }
  | { t: 'win'; result: HandResult }
  | { t: 'exhausted'; result: HandResult };

export type EventHook = (e: GameEvent) => Promise<void> | void;

/** Plays one hand to the end. Does not settle scores (call g.settle). */
export async function playHand(g: Game, agents: Agent[], hook: EventHook = () => {}): Promise<HandResult> {
  const dealFlowers = g.deal();
  await hook({ t: 'deal', dice: g.dice });
  for (const f of dealFlowers) await hook({ t: 'flower', p: f.p, tile: f.tile });

  let p = g.dealer;
  let needDraw = true;
  let fromBack = false;
  for (let guard = 0; guard < 1000; guard++) {
    g.turn = p;
    if (needDraw) {
      if (agents[p].draw && g.wall.length > 0) await agents[p].draw!(g, p, fromBack);
      const { tile, flowers } = g.draw(p, fromBack);
      for (const f of flowers) await hook({ t: 'flower', p, tile: f });
      if (!tile) {
        const result: HandResult = { winner: null, from: null, selfDrawn: false, score: null, deltas: [0, 0, 0, 0], winTile: null };
        await hook({ t: 'exhausted', result });
        return result;
      }
      await hook({ t: 'draw', p, tile, back: fromBack });
    }
    const opts = g.selfOptions(p, needDraw, needDraw && fromBack);
    const act = await agents[p].self(g, p, opts);

    if (act.type === 'tsumo' && opts.tsumo) {
      const pl = g.players[p];
      const result = g.winResult(p, opts.tsumo, true, null, pl.lastDraw!);
      await hook({ t: 'win', result });
      return result;
    }
    if (act.type === 'kong') {
      if (act.added && opts.addedKongs.includes(act.k)) {
        const { meld, tile } = g.addedKong(p, act.k);
        await hook({ t: 'kong', p, meld, added: true });
        // robbing the kong
        const choices: (ClaimChoice | null)[] = [null, null, null, null];
        for (let i = 1; i <= 3; i++) {
          const q = (p + i) % 4;
          const o = g.claimOptions(q, tile, p, true);
          if (o.win) choices[q] = await agents[q].claim(g, q, tile, p, o);
        }
        const r = resolveClaims(p, choices);
        if (r && r.choice.type === 'win') {
          g.robKong(p, meld);
          const o = g.claimOptions(r.p, tile, p, true);
          const result = g.winResult(r.p, o.win!, false, p, tile);
          await hook({ t: 'win', result });
          return result;
        }
      } else if (!act.added && opts.concealedKongs.includes(act.k)) {
        const meld = g.concealedKong(p, act.k);
        await hook({ t: 'kong', p, meld, added: false });
      } else throw new Error('illegal kong');
      needDraw = true;
      fromBack = true;
      continue;
    }
    if (act.type !== 'discard') throw new Error('illegal action ' + act.type);

    const tile = g.discard(p, act.id);
    await hook({ t: 'discard', p, tile });

    const choices: (ClaimChoice | null)[] = [null, null, null, null];
    const allOpts: (ClaimOptions | null)[] = [null, null, null, null];
    for (let i = 1; i <= 3; i++) {
      const q = (p + i) % 4;
      const o = g.claimOptions(q, tile, p);
      allOpts[q] = o;
      if (hasClaim(o)) choices[q] = await agents[q].claim(g, q, tile, p, o);
    }
    const r = resolveClaims(p, choices);
    if (!r) {
      p = (p + 1) % 4;
      needDraw = true;
      fromBack = false;
      continue;
    }
    const o = allOpts[r.p]!;
    if (r.choice.type === 'win' && o.win) {
      const result = g.winResult(r.p, o.win, false, p, tile);
      await hook({ t: 'win', result });
      return result;
    }
    const type = r.choice.type as 'chow' | 'pung' | 'kong';
    const meld = g.claim(r.p, r.choice);
    await hook({ t: 'claim', p: r.p, type, meld, from: p });
    p = r.p;
    needDraw = type === 'kong';
    fromBack = type === 'kong';
  }
  throw new Error('hand did not finish');
}
