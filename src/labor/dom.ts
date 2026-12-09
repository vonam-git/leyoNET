/**
 * Kleine DOM-Helfer für das Labor. Texte werden immer als Text gesetzt (textContent), nie als
 * HTML: Die Website erlaubt nur eigene Skripte und keine style-Attribute (CSP).
 */
import type { VNode } from '../ui/aufbau';

type Child = Node | string | false | null | undefined;
type Attrs = Record<string, string | number | boolean | undefined>;

const SVG_NS = 'http://www.w3.org/2000/svg';

function apply(el: Element, attrs: Attrs, children: Child[]) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== false && c !== null && c !== undefined) el.append(typeof c === 'string' ? document.createTextNode(c) : c);
}

/** HTML-Element mit Attributen und Kindern. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  apply(el, attrs, children);
  return el;
}

/** SVG-Element mit Attributen und Kindern. */
export function s(tag: string, attrs: Attrs = {}, ...children: Child[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag) as SVGElement;
  apply(el, attrs, children);
  return el;
}

/** Baum aus aufbau.ts (Paketdetails wie in App und Wiki) als DOM. */
export function vnode(node: VNode): Node {
  if (node.tag === '#text') return document.createTextNode(node.text ?? '');
  const el = document.createElement(node.tag);
  if (node.cls) el.className = node.cls;
  if (node.title) el.title = node.title;
  for (const [k, v] of Object.entries(node.attrs ?? {})) el.setAttribute(k, v);
  if (node.text !== undefined) el.append(node.text);
  for (const c of node.children ?? []) el.append(vnode(c));
  return el;
}

export function clear(el: Element) {
  while (el.firstChild) el.firstChild.remove();
}
