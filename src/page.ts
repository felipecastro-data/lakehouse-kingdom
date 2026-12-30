// The parts of the page that every screen uses: making elements, pictures from the sprite sheet, and labels on the board.
import type { BoardScene } from './BoardScene';
import sprites from './assets/sprites.json';

export type Art = keyof typeof sprites.frames;

/** The part of the board image that the path shows, in world units. `x` and `y` are where tile (0, 0) is in it. */
export const PATH_VIEW = { width: 1320, height: 850, x: 660, y: 160 };

export const element = (id: string) => document.getElementById(id)!;

/** A length on the board as a CSS length that grows with the path. */
export function inPath(units: number): string {
  return `${((units / PATH_VIEW.width) * 100).toFixed(3)}cqi`;
}

/** One picture from the sheet of sprites, standing where its parent says. */
export function drawArt(art: Art): HTMLElement {
  const { frame, spriteSourceSize, sourceSize, density, anchor } = sprites.frames[art];
  const sheet = sprites.meta.size;
  return h('i', {
    class: `art ${art}`,
    style: [
      `width: ${inPath(frame.w / density)}`,
      `aspect-ratio: ${frame.w} / ${frame.h}`,
      `margin-left: ${inPath((spriteSourceSize.x - anchor.x * sourceSize.w) / density)}`,
      `margin-top: ${inPath((spriteSourceSize.y - anchor.y * sourceSize.h) / density)}`,
      `background-size: ${(sheet.w / frame.w) * 100}% auto`,
      `background-position: ${(frame.x / (sheet.w - frame.w)) * 100}% ${(frame.y / (sheet.h - frame.h)) * 100}%`,
    ].join('; '),
  });
}

/** For the middle of a sentence. */
export function lower(name: string): string {
  return name[0].toLowerCase() + name.slice(1);
}

/** Creates an element. Functions become event listeners, booleans switch an attribute on or off. */
export function h(tag: string, attributes: Record<string, string | boolean | (() => void)>, ...children: (Node | string)[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') node.addEventListener(name.slice(2), value);
    else if (typeof value === 'boolean') node.toggleAttribute(name, value);
    else if (value) node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
}

/** Redrawing replaces buttons, so give the keyboard focus back to the same one. */
export function keepFocus(draw: () => void): void {
  const key = document.activeElement?.getAttribute('data-key');
  draw();
  if (key) document.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus();
}

/** Keeps every label at its place on the board. */
export function placeLabels(scene: BoardScene): void {
  const zoom = scene.pageZoom();
  for (const label of document.querySelectorAll<HTMLElement>('.stop')) {
    const { x, y } = scene.stopOnPage(Number(label.dataset.stop));
    label.style.translate = `${x}px ${y}px`;
    label.style.setProperty('--zoom', String(zoom));
  }
}

/** A table of plain text. The first row is the header. */
export function plainTable([head, ...rows]: string[][]): HTMLElement {
  return h(
    'table',
    { class: head.length > 4 ? 'wide' : '' },
    h('thead', {}, h('tr', {}, ...head.map((name) => h('th', { scope: 'col' }, name)))),
    h('tbody', {}, ...rows.map((row) => h('tr', {}, ...row.map((cell) => h('td', { class: cell === 'NULL' ? 'null' : '' }, cell))))),
  );
}
