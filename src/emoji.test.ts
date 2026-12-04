// Keine Emojis in Oberfläche, Texten, Website und Doku: Symbole kommen aus Icon.svelte (eigene
// Linien-Icons). Typografische Zeichen wie ★ ☆ ✓ ✗ ✎ → bleiben erlaubt.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
// Zeichen, die standardmässig farbig als Emoji erscheinen, dazu Zeichen, die viele Systeme als Emoji
// zeigen (⚠ ✏ ✉ ⚙ ✔ ⏸ ⏭ ⏮ ⏱ ℹ …), und die Variantenauswahl U+FE0F («als Emoji zeigen»).
const EMOJI = /[\p{Emoji_Presentation}⚠✏✉⚙✔⏸⏭⏮⏱ℹ❗⚡️]/u;

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (name === 'node_modules' || name.startsWith('.')) return [];
    if (statSync(join(root, rel)).isDirectory()) return files(rel, ext);
    return ext.test(name) && !name.endsWith('.test.ts') ? [rel] : [];
  });
}

describe('keine Emojis', () => {
  const all = [
    ...files('src', /\.(ts|svelte|json)$/),
    ...files('server', /\.(cjs|js)$/),
    ...files('website/httpdocs', /\.(html|js|css)$/),
    ...files('docs', /\.md$/),
    'README.md',
  ];
  it.each(all)('%s', (file) => {
    const hits = readFileSync(join(root, file), 'utf8')
      .split('\n')
      .map((line, i) => [i + 1, line.match(EMOJI)?.[0]] as const)
      .filter(([, m]) => m)
      .map(([n, m]) => `${file}:${n} ${m}`);
    expect(hits).toEqual([]);
  });
});
