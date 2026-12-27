import table from "./go-back-links.json";
import { splitGoBackLine, type GoBackLink } from "./go-back-line";
import type { ParsedZoneData } from "./zone-parser";

/**
 * "Click to go back to part 1" lines lost their links when the articles were
 * copied. The table says where each one led: read from the original pages, or
 * from the article number or part named in the line itself.
 * Article id -> { wording in the line: target article id }
 */
const LINKS = table as Record<string, Record<string, string>>;

export function goBackLinksFor(articleId: string, exists: (id: string) => boolean): GoBackLink[] {
  return Object.entries(LINKS[articleId] ?? {})
    .filter(([, id]) => exists(id))
    .map(([label, id]) => ({ label, id }))
    .sort((a, b) => b.label.length - a.label.length);
}

/** Marks the lines in the body as wikilinks, for the usual link step to resolve. */
export function linkGoBackLines(body: string, links: GoBackLink[]): string {
  if (links.length === 0) return body;
  return body
    .split("\n")
    .map((line) =>
      splitGoBackLine(line, links)
        .map((p) => (typeof p === "string" ? p : `[[${p.id}|${p.label}]]`))
        .join(""),
    )
    .join("\n");
}

/** Links whose line the page does not show anywhere. */
export function unshownGoBackLinks(zones: ParsedZoneData, links: GoBackLink[]): GoBackLink[] {
  const { notesIntro, footnotes, bibliography, furtherReading } = zones.backMatter;
  const shown = [
    ...zones.bodyMarkdown.split("\n"),
    ...notesIntro, ...footnotes.map((f) => f.text), ...bibliography, ...furtherReading,
  ];
  return links.filter((l) => !shown.some((line) => line.includes(l.label)));
}
