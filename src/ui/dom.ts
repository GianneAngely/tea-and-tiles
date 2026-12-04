import { tileBackSVG, tileFaceSVG } from '../render/tileArt';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll(sel)] as T[];

export function h(html: string): HTMLElement {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLElement;
}

/** Static mini tile (for menus, results, guides). k < 0 = tile back. */
export function mini(k: number, cls = ''): string {
  return `<span class="mt ${cls}">${k < 0 ? tileBackSVG() : tileFaceSVG(k)}</span>`;
}

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
