/**
 * Lernziel-Liste aus einer Prüfung/Aufgabe – zum Weitergeben an die Lernenden (Vorbereiten/Üben).
 *
 * Bewusst **ohne Sollwerte und ohne Prüflogik**: es werden nur die Ziel-*Texte* («Was du können
 * musst») übernommen, nach Teilen (section) gegliedert. Die eigentlichen Checks, Hinweise und
 * Antworten bleiben aussen vor, damit keine erwarteten Werte verraten werden
 * (Datenschutz/Prüfungssicherheit).
 */

/** Ein Ziel, reduziert auf das, was Lernende vorab sehen dürfen. */
export interface ObjectiveItem {
  text: string;
  section?: string;
  points?: number;
}

/** Beschriftungen (sprachabhängig, von der Oberfläche geliefert). */
export interface ObjectiveLabels {
  /** Überschrift-Zusatz, z.B. «Lernziele». */
  heading: string;
  /** Einleitungssatz unter der Überschrift. */
  intro: string;
  /** Name für Ziele ohne Teil, z.B. «Allgemein». */
  general: string;
  /** Summenzeile, z.B. «Total». */
  total: string;
  /** Punkte-Beschriftung für n Punkte, z.B. (n) => `${n} Punkte`. */
  points: (n: number) => string;
}

/** Ziele nach Teil (section) gruppieren, Reihenfolge des ersten Vorkommens bewahrend. */
function groupBySection(items: readonly ObjectiveItem[], general: string): { section: string; items: ObjectiveItem[] }[] {
  const order: string[] = [];
  const byName = new Map<string, ObjectiveItem[]>();
  for (const item of items) {
    const name = item.section?.trim() || general;
    if (!byName.has(name)) {
      byName.set(name, []);
      order.push(name);
    }
    byName.get(name)!.push(item);
  }
  return order.map((section) => ({ section, items: byName.get(section)! }));
}

/**
 * Erzeugt die Lernziel-Liste als Markdown-Text zum Kopieren. `title` ist der Titel der Prüfung,
 * `items` die Ziele (nur Text/Teil/Punkte). Punkte werden nur gezeigt, wenn mindestens ein Ziel
 * welche hat; Teil-Überschriften nur, wenn es mehr als einen Teil gibt.
 */
export function learningObjectives(title: string, items: readonly ObjectiveItem[], labels: ObjectiveLabels): string {
  const showPoints = items.some((i) => i.points !== undefined);
  const groups = groupBySection(items, labels.general);
  const multipleSections = groups.length > 1;

  const lines: string[] = [];
  lines.push(`# ${title.trim() || labels.heading} – ${labels.heading}`, '', labels.intro, '');

  let total = 0;
  for (const group of groups) {
    if (multipleSections) lines.push(`## ${group.section}`, '');
    for (const item of group.items) {
      const text = item.text.trim() || '—';
      total += item.points ?? 0;
      lines.push(showPoints && item.points !== undefined ? `- ${text} (${labels.points(item.points)})` : `- ${text}`);
    }
    lines.push('');
  }

  if (showPoints) lines.push(`**${labels.total}: ${labels.points(total)}**`);
  return lines.join('\n').replace(/\n+$/, '') + '\n';
}
