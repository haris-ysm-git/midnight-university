import type { TagLink } from "./backlinks";

/** One line of the Feed. Everything else about an article is loaded when its row is opened. */
export interface FeedRow {
  id: string;
  title: string;
  date: string;
  /** Position of its first topic's group in TOPIC_CATEGORIES, or -1. */
  group: number;
}

export type PackedFeedRow = [id: string, title: string, date: string, group: number];

export interface FeedDetail {
  titleEn: string;
  text: string;
  tags: Pick<TagLink, "label" | "href">[];
  info: string;
}

/** The part of the archive an article's details are stored in: its year, or "undated". */
export function feedYear(date: string): string {
  return /^\d{4}/.test(date) ? date.slice(0, 4) : "undated";
}
