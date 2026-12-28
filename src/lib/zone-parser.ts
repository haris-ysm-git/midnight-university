import { findBackMatter } from "./back-matter";
import { buildReport } from "./build-report";
import { withoutOldSiteMenu } from "./old-site-menu";

export interface ParsedZoneData {
  openingMatter: {
    h1Title: string;
    monoId: string;
    creditByline?: string;
    epigraph?: {
      quote: string;
      attribution?: string;
    };
    provenanceLines: string[];
    introduction: string[];
  };
  bodyMarkdown: string;
  backMatter: {
    notesIntro: string[];
    footnotes: { number: number; text: string }[];
    bibliography: string[];
    furtherReading: string[];
    pictures: string[];
    hasBackMatter: boolean;
  };
  tableOfContents: {
    depth: number;
    text: string;
    slug: string;
  }[];
  isFellBack: boolean;
}

/** Heading text as readers see it, without link brackets or bold marks. */
function plainHeading(text: string): string {
  return text
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\\([^\w\s])/g, "$1")
    .trim();
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\p{M}\s-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export function parseArticleZones(
  sourceContent: string,
  articleId: string,
  fileName: string = "unknown.md"
): ParsedZoneData {
  const rawContent = withoutOldSiteMenu(sourceContent);
  const result: ParsedZoneData = {
    openingMatter: {
      h1Title: "",
      monoId: articleId,
      provenanceLines: [],
      introduction: [],
    },
    bodyMarkdown: "",
    backMatter: {
      notesIntro: [],
      footnotes: [],
      bibliography: [],
      furtherReading: [],
      pictures: [],
      hasBackMatter: false,
    },
    tableOfContents: [],
    isFellBack: false,
  };

  try {
    const lines = rawContent.split(/\r?\n/);
    let i = 0;

    // 1. Skip Frontmatter if present
    if (lines[0]?.trim() === "---") {
      i++;
      while (i < lines.length && lines[i].trim() !== "---") {
        i++;
      }
      i++; // skip closing ---
    }

    // 2. Find H1
    let h1LineIndex = -1;
    for (let j = i; j < lines.length; j++) {
      if (lines[j].startsWith("# ")) {
        h1LineIndex = j;
        break;
      }
    }

    // A few articles open with credits and a quote above the title
    const beforeTitle = h1LineIndex === -1 ? [] : lines.slice(i, h1LineIndex);

    if (h1LineIndex !== -1) {
      const rawH1 = lines[h1LineIndex].replace(/^#\s+/, "").trim();
      
      // Split ID and credits from H1: e.g. "0187 ปรัชญา... (Jacques Derrida) (สมเกียรติ : แปล)"
      // Match leading ID if present
      const idMatch = rawH1.match(/^(\d{4}(?:-\d+)?)\s*(.*)$/);
      let cleanH1 = rawH1;
      if (idMatch) {
        result.openingMatter.monoId = idMatch[1];
        cleanH1 = idMatch[2];
      }

      // Check trailing parenthesized credits
      const creditMatch = cleanH1.match(/^(.*?)\s*(\([^)]+(?::|แปล|เรียบเรียง|บรรยาย|วิจัย)[^)]*\))$/);
      if (creditMatch) {
        result.openingMatter.h1Title = creditMatch[1].trim();
        result.openingMatter.creditByline = creditMatch[2].trim();
      } else {
        result.openingMatter.h1Title = cleanH1;
      }

      i = h1LineIndex + 1;
    }

    // 3. Collect Opening Matter & Find Body Start
    // Body start heuristics:
    // (a) Heading of depth 2, 3 or 4: /^##\s+/, /^###\s+/ or /^####\s+/
    // (b) Paragraph beginning with bold speaker: /^\*\*[^*]+\*\*\s*:/
    let bodyStartIndex = -1;
    for (let j = i; j < lines.length; j++) {
      const line = lines[j].trim();
      if (/^##\s+/.test(line) || /^###\s+/.test(line) || /^####\s+/.test(line)) {
        bodyStartIndex = j;
        break;
      }
      if (/^\*\*[^*]+\*\*\s*:/.test(line)) {
        bodyStartIndex = j;
        break;
      }
    }

    // If no explicit body start found, check for a thematic break '---' after H1
    if (bodyStartIndex === -1) {
      for (let j = i; j < lines.length; j++) {
        if (lines[j].trim() === "---") {
          bodyStartIndex = j + 1;
          break;
        }
      }
    }

    // Still not found: treat everything after epigraph as body
    if (bodyStartIndex === -1) {
      bodyStartIndex = i;
    }

    // Extract blocks between H1 and bodyStartIndex (Opening Matter)
    const openingLines = [...beforeTitle, "", ...lines.slice(i, bodyStartIndex)];
    const openingBlocks: string[] = [];
    let currentBlock: string[] = [];

    for (const line of openingLines) {
      if (line.trim() === "" || line.trim() === "---") {
        if (currentBlock.length > 0) {
          openingBlocks.push(currentBlock.join("\n").trim());
          currentBlock = [];
        }
      } else {
        currentBlock.push(line);
      }
    }
    if (currentBlock.length > 0) {
      openingBlocks.push(currentBlock.join("\n").trim());
    }

    // Process Opening Blocks:
    // Check first or second block for Epigraph (blockquote)
    let epigraphBlockIndex = -1;
    for (let b = 0; b < Math.min(3, openingBlocks.length); b++) {
      if (openingBlocks[b].startsWith(">")) {
        epigraphBlockIndex = b;
        const epigraphRaw = openingBlocks[b].replace(/^>\s?/gm, "").trim();
        const attributionMatch = epigraphRaw.match(/^([\s\S]*?)\s*(\([^)]+\))$/);
        if (attributionMatch) {
          result.openingMatter.epigraph = {
            quote: attributionMatch[1].trim(),
            attribution: attributionMatch[2].trim(),
          };
        } else {
          result.openingMatter.epigraph = {
            quote: epigraphRaw,
          };
        }
        break;
      }
    }

    const isCreditLine = (block: string) =>
      block.length <= 140 && !/^(#|>|[-*+] )|!\[|\[\[|\]\(|\*\*|\\/.test(block);
    const rest = openingBlocks.filter((_, b) => b !== epigraphBlockIndex);
    let credits = 0;
    while (credits < rest.length && credits < 12 && isCreditLine(rest[credits])) credits++;
    result.openingMatter.provenanceLines = rest.slice(0, credits);
    result.openingMatter.introduction = rest.slice(credits).flatMap((block) => [block, ""]);

    // 4. Split the closing notes and references from the body
    const remainingLines = lines.slice(bodyStartIndex);
    const backMatter = findBackMatter(remainingLines);
    let bodyLines = backMatter ? remainingLines.slice(0, backMatter.start) : remainingLines;
    if (backMatter) {
      result.backMatter = { ...backMatter.sections, hasBackMatter: true };
    }
    while (bodyLines.length > 0 && /^(?:---)?$/.test(bodyLines[bodyLines.length - 1].trim())) {
      bodyLines = bodyLines.slice(0, -1);
    }

    // Ensure all introductory paragraphs are part of the body markdown pipeline
    if (result.openingMatter.introduction.length > 0) {
      bodyLines = [...result.openingMatter.introduction, "", ...bodyLines];
      result.openingMatter.introduction = [];
    }

    // 5. Build Table of Contents and anchors from body headings
    let processedBodyText = bodyLines.join("\n");

    const headingRegex = /^(#{2,4})\s+(.+)$/gm;
    let headingMatch;
    while ((headingMatch = headingRegex.exec(processedBodyText)) !== null) {
      const depth = headingMatch[1].length;
      const text = plainHeading(headingMatch[2]);
      const slug = slugifyHeading(text);
      result.tableOfContents.push({ depth, text, slug });
    }

    // 6. Footnote Inline Linking Heuristic
    if (result.backMatter.footnotes.length > 0) {
      const availableFootnotes = new Set(result.backMatter.footnotes.map((f) => f.number));
      const referencedFootnotes = new Set<number>();

      // Replace (N) in body that are NOT at line start
      processedBodyText = processedBodyText.replace(
        /(?<=[^\n])\s*\(([0-9]+)\)(?!\))/g,
        (match, numStr) => {
          const num = parseInt(numStr, 10);
          if (availableFootnotes.has(num)) {
            referencedFootnotes.add(num);
            return ` <sup id="fnref-${num}"><a href="#fn-${num}" class="footnote-ref text-[var(--gold)] font-mono text-[10px] hover:underline" data-fn="${num}">[${num}]</a></sup>`;
          }
          return match;
        }
      );

      // Warning check for missing footnote references or markers
      for (const fn of result.backMatter.footnotes) {
        if (!referencedFootnotes.has(fn.number)) {
          buildReport.add({
            type: "footnote_mismatch",
            file: fileName,
            message: `Footnote note (${fn.number}) exists in back matter but has no inline marker in body text.`,
          });
        }
      }
    }

    result.bodyMarkdown = processedBodyText;
  } catch (err: any) {
    // Graceful fallback to default prose styling
    buildReport.add({
      type: "non_conforming_structure",
      file: fileName,
      message: `Failed to parse article zones: ${err?.message || err}. Falling back to default prose.`,
    });
    result.isFellBack = true;
    result.bodyMarkdown = rawContent;
  }

  return result;
}
