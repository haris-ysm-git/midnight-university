export interface BackMatterSections {
  /** Lines between the footnotes heading and the first note. */
  notesIntro: string[];
  footnotes: { number: number; text: string }[];
  bibliography: string[];
  furtherReading: string[];
  /** Addresses of pictures among or after the notes. */
  pictures: string[];
}

type Section = "notes" | "bibliography" | "reading";

const MARKERS: [Section, RegExp][] = [
  ["notes", /^(?:เชิงอรรถ|Footnotes)/i],
  ["bibliography", /^(?:บรรณานุกรม|เอกสารอ้างอิง|Bibliography|References)/i],
  ["reading", /^(?:หนังสืออ่านเพิ่มเติม|Further Reading)/i],
];
const PLAIN_HEADING =
  /^(?:เชิงอรรถ|บรรณานุกรม|เอกสารอ้างอิง|หนังสืออ่านเพิ่มเติม|Footnotes|Bibliography|References|Further Reading|[\s():/-])+$/i;
const RULE = /^(?:[-+*_=]\s*){3,}$/;

// Longer than this and the text is the article going on, not a note or a reference.
const MAX_HEADING = 80;
const MAX_INTRO = 400;
const MAX_NOTE_TAIL = 4000;
const MAX_ENTRY = 900;

/** A year, web address, page or printing: what most lines of a real reference list carry. */
const REFERENCE_SIGN = /(?:1[89]|20|2[45])\d\d|[๐-๙]{4}|https?:|พิมพ์|หน้า/;

/** Tells a reference list from an article that goes on after one. */
function readsAsReferences(entries: string[]): boolean {
  if (entries.join("").length <= 4000) return true;
  return entries.filter((entry) => REFERENCE_SIGN.test(entry)).length >= entries.length * 0.4;
}

const unquote = (line: string) => line.replace(/^\s*(?:>\s?)+/, "").trim();
/** Notes are shown as plain text, so link and escape codes would be visible. */
const plain = (line: string) =>
  line.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/\*\*/g, "").replace(/\\([<>\[\]*_.#()-])/g, "$1");
const headingText = (line: string) => line.replace(/^#+\s*/, "").replace(/\*\*/g, "").trim();

function sectionOf(line: string): Section | null {
  const text = headingText(unquote(line));
  // "เชิงอรรถที่ 3" points at a note; it does not open the notes.
  if (text.length > MAX_HEADING || /^เชิงอรรถที่/.test(text)) return null;
  return MARKERS.find(([, marker]) => marker.test(text))?.[0] ?? null;
}

/** Reads the lines as notes and references, or gives null if anything in them is neither. */
function readSections(lines: string[]): BackMatterSections | null {
  const out: BackMatterSections = { notesIntro: [], footnotes: [], bibliography: [], furtherReading: [], pictures: [] };
  let section: Section | null = null;
  let introLength = 0;
  let noteTail = 0;
  let inNote = false;
  let afterBlank = false;

  for (const raw of lines) {
    const line = unquote(raw);
    const text = plain(line);
    if (line === "" || RULE.test(line)) {
      afterBlank = true;
      continue;
    }

    const next = sectionOf(raw);
    if (next) {
      section = next;
      inNote = false;
      const heading = headingText(text);
      // The page has its own headings; one that says more than the plain word is kept.
      if (!PLAIN_HEADING.test(heading)) {
        if (next === "notes") out.notesIntro.push(heading);
        else (next === "bibliography" ? out.bibliography : out.furtherReading).push(heading);
      }
      continue;
    }
    const picture = line.match(/^!\[[^\]]*\]\((\S+)\)$/);
    if (picture) {
      out.pictures.push(picture[1]);
      continue;
    }
    if (/^#{1,6}\s|!\[/.test(line)) return null;

    if (section === "notes") {
      const note = text.match(/^\((\d{1,3})\)\s*(.+)$/);
      if (note) {
        out.footnotes.push({ number: parseInt(note[1], 10), text: note[2] });
        inNote = true;
        noteTail = 0;
      } else if (inNote) {
        if (afterBlank) noteTail += line.length;
        if (noteTail > MAX_NOTE_TAIL) return null;
        out.footnotes[out.footnotes.length - 1].text += `\n${text}`;
      } else {
        introLength += line.length;
        if (out.footnotes.length > 0 || introLength > MAX_INTRO) return null;
        out.notesIntro.push(text);
      }
    } else {
      if (line.length > MAX_ENTRY) return null;
      (section === "bibliography" ? out.bibliography : out.furtherReading).push(text);
    }
    afterBlank = false;
  }

  if (!readsAsReferences([...out.bibliography, ...out.furtherReading])) return null;
  if (out.notesIntro.length > 0 && out.footnotes.length === 0) return null;
  return out.footnotes.length + out.bibliography.length + out.furtherReading.length > 0 ? out : null;
}

/**
 * Finds the notes and references that end an article. A heading such as
 * "เชิงอรรถ" also turns up in introductions and between chapters, so a heading
 * only counts when everything after it reads as notes or references. Otherwise
 * the text stays in the article, where nothing can be lost.
 */
export function findBackMatter(lines: string[]): { start: number; sections: BackMatterSections } | null {
  for (let start = 0; start < lines.length; start++) {
    if (!sectionOf(lines[start])) continue;
    const sections = readSections(lines.slice(start));
    if (sections) return { start, sections };
  }
  return null;
}
