/** Kept apart from the link table, so the table never reaches the browser. */
export interface GoBackLink {
  label: string;
  id: string;
}

const isGoBackLine = (line: string) => line.length <= 400 && /กลับ|คลิก/.test(line);

/** Splits a line into plain text and links. */
export function splitGoBackLine(line: string, links: GoBackLink[]): (string | GoBackLink)[] {
  let parts: (string | GoBackLink)[] = [line];
  if (!isGoBackLine(line)) return parts;
  for (const link of links) {
    const at = parts.findIndex((p) => typeof p === "string" && p.includes(link.label));
    if (at === -1) continue;
    const text = parts[at] as string;
    const from = text.indexOf(link.label);
    parts = [
      ...parts.slice(0, at),
      text.slice(0, from), link, text.slice(from + link.label.length),
      ...parts.slice(at + 1),
    ].filter((p) => p !== "");
  }
  return parts;
}
