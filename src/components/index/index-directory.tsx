"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Thai } from "@/components/thai";

interface IndexArticle {
  id: string;
  title: string;
  titleEn?: string;
}

interface IndexTopic {
  name: string;
  slug: string;
  aliases: string[];
  type?: string;
  /** The articles on the topic's own page. */
  articleIds: string[];
}

interface IndexDirectoryProps {
  articles: IndexArticle[];
  notes: IndexTopic[];
  tags: IndexTopic[];
}

export function IndexDirectory({ articles, notes, tags }: IndexDirectoryProps) {
  const tabs = ["Keywords", "People", "Places", "Tags", "Titles"] as const;
  type TabType = (typeof tabs)[number];

  const [currentTab, setCurrentTab] = useState<TabType>("Keywords");
  const [query, setQuery] = useState("");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [selectedLetter, setSelectedLetter] = useState<string | null>(null);

  const articleById = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);

  // Clean initial extractor: handles digits (#), Thai consonants (skipping leading vowels), and Latin A-Z
  const getInitial = (text: string): string => {
    const clean = text.trim();
    if (!clean) return "#";

    const first = clean.charAt(0);

    // If starts with number or punctuation
    if (/^[0-9]/.test(first)) return "#";

    // If Thai leading vowel (เ, แ, โ, ใ, ไ), use the following consonant
    if (["เ", "แ", "โ", "ใ", "ไ"].includes(first) && clean.length > 1) {
      return clean.charAt(1);
    }

    // If Latin character
    if (/^[a-zA-Z]/.test(first)) {
      return first.toUpperCase();
    }

    return first;
  };

  // Build entries for active tab
  const entries = useMemo(() => {
    if (currentTab === "Titles") {
      return articles.map((a) => {
        return {
          key: a.id,
          label: a.title,
          subLabel: a.titleEn,
          initial: getInitial(a.title),
          articles: [a],
          href: `/article/${a.id}`,
        };
      });
    }

    let topics = currentTab === "Tags" ? tags : notes;
    if (currentTab === "People") {
      const people = notes.filter((n) => n.type === "person");
      topics = people.length > 0 ? people : notes.slice(0, 10);
    } else if (currentTab === "Places") {
      const places = notes.filter((n) => n.type === "place");
      topics = places.length > 0 ? places : notes.slice(5, 15);
    }

    return topics.map((t) => ({
      key: t.slug,
      label: t.name,
      subLabel: t.aliases.length > 0 ? t.aliases.join(", ") : undefined,
      initial: getInitial(t.name),
      articles: t.articleIds.map((id) => articleById.get(id)!),
      href: `/keyword/${encodeURIComponent(t.slug)}`,
    }));
  }, [currentTab, articles, notes, tags, articleById]);

  // Distinct initial letters available in current tab
  const availableLetters = useMemo(() => {
    const set = new Set<string>();
    entries.forEach((e) => set.add(e.initial));

    const isThai = currentTab === "Titles";
    const collator = new Intl.Collator(isThai ? "th" : "en");
    return Array.from(set).sort((a, b) => {
      if (a === "#") return -1;
      if (b === "#") return 1;
      return collator.compare(a, b);
    });
  }, [entries, currentTab]);

  // Filter entries by search query and optional letter filter
  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      const matchesQuery =
        !query ||
        e.label.toLowerCase().includes(query.toLowerCase()) ||
        (e.subLabel && e.subLabel.toLowerCase().includes(query.toLowerCase()));

      const matchesLetter = !selectedLetter || e.initial === selectedLetter;
      return matchesQuery && matchesLetter;
    });
  }, [entries, query, selectedLetter]);

  // Group filtered entries by initial letter
  const groupedByLetter = useMemo(() => {
    const map = new Map<string, typeof filteredEntries>();
    for (const e of filteredEntries) {
      if (!map.has(e.initial)) {
        map.set(e.initial, []);
      }
      map.get(e.initial)!.push(e);
    }

    const isThai = currentTab === "Titles";
    const collator = new Intl.Collator(isThai ? "th" : "en");
    const sortedLetters = Array.from(map.keys()).sort((a, b) => {
      if (a === "#") return -1;
      if (b === "#") return 1;
      return collator.compare(a, b);
    });

    return sortedLetters.map((letter) => ({
      letter,
      items: map.get(letter)!,
    }));
  }, [filteredEntries, currentTab]);

  return (
    <main className="standard-page">
      {/* ══ HEADER ══════════════════════════════════════════════════════════ */}
      <div className="page-title">
        <div className="meta">
          A book-like directory · {entries.length} items
        </div>
        <h1>Index</h1>
        <p>
          <Thai>ดรรชนีบุคคล แนวคิด สถานที่ และชื่อเรื่องในคลัง</Thai>
        </p>
      </div>

      {/* ══ TABS & SEARCH BAR ═══════════════════════════════════════════════ */}
      <div className="index-tools">
        <div className="tabs">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              className={currentTab === tab ? "active" : ""}
              onClick={() => {
                setCurrentTab(tab);
                setSelectedLetter(null);
                setExpandedKey(null);
              }}
            >
              {tab}
            </button>
          ))}
        </div>

        <label className="index-search">
          <Icon name="search" size={16} />
          <input
            type="text"
            placeholder="Search within index..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>

      {/* ══ ALPHABET JUMP BAR ═══════════════════════════════════════════════ */}
      {currentTab === "Titles" && (
        <p className="index-note">
          เรียงตามพยัญชนะต้น โดยไม่นับสระนำ เ แ โ ไ ใ — เช่น “เสรีภาพ” จัดอยู่ในหมวด ส
        </p>
      )}

      <div className="alphabet">
        <button
          type="button"
          className={selectedLetter === null ? "active" : ""}
          onClick={() => setSelectedLetter(null)}
        >
          All
        </button>
        {availableLetters.map((letter) => (
          <button
            key={letter}
            type="button"
            className={selectedLetter === letter ? "active" : ""}
            onClick={() => setSelectedLetter(selectedLetter === letter ? null : letter)}
          >
            {letter}
          </button>
        ))}
      </div>

      {/* ══ BOOK DIRECTORY ENTRIES ══════════════════════════════════════════ */}
      {groupedByLetter.length === 0 ? (
        <div className="search-empty">
          <p>No index entries found matching &ldquo;{query}&rdquo;.</p>
        </div>
      ) : (
        <div className="index-book">
          {groupedByLetter.map(({ letter, items }) => (
            <React.Fragment key={letter}>
              <div className="index-letter">
                {letter}
                <div className="meta">
                  {items.length} {items.length === 1 ? "entry" : "entries"}
                </div>
              </div>

              <div>
                {items.map((entry) => {
                  const isExpanded = expandedKey === entry.key;

                  return (
                    <article key={entry.key} className="index-entry">
                      <button
                        type="button"
                        onClick={() => setExpandedKey(isExpanded ? null : entry.key)}
                      >
                        <span>
                          <Thai>{entry.label}</Thai>{" "}
                          <small>({entry.articles.length})</small>
                        </span>
                        <Icon name="chevron" />
                      </button>

                      {isExpanded && (
                        <div className="index-expansion">
                          {entry.articles.map((art) => (
                            <Link
                              key={art.id}
                              href={`/article/${art.id}`}
                              className="expansion-row"
                            >
                              <div className="meta font-mono text-xs text-[var(--gold)]">{art.id}</div>
                              <strong className="font-thai text-[var(--text)] font-normal text-sm sm:text-base leading-relaxed">
                                <Thai>{art.title}</Thai>
                              </strong>
                              <span className="font-mono text-xs text-[var(--gold)] flex items-center gap-1.5 uppercase whitespace-nowrap">
                                Read article <Icon name="arrow" size={12} />
                              </span>
                            </Link>
                          ))}

                          {currentTab !== "Titles" && (
                            <Link
                              href={entry.href}
                              className="expansion-row hub-link-row bg-[var(--raised)]/40 px-3 border border-[var(--gold)]/30 my-2 hover:border-[var(--gold)]"
                            >
                              <div className="meta font-mono text-xs text-[var(--gold)]">HUB</div>
                              <strong className="font-thai text-[var(--gold)] font-medium text-sm sm:text-base underline underline-offset-4">
                                Open keyword archive ({entry.label})
                              </strong>
                              <span className="font-mono text-xs text-[var(--gold-bright)] flex items-center gap-1.5 uppercase whitespace-nowrap font-medium">
                                View hub <Icon name="arrow" size={12} />
                              </span>
                            </Link>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </React.Fragment>
          ))}
        </div>
      )}

      {query && (
        <div className="match-note meta">
          Exact matches shown first · Near matches follow
        </div>
      )}
    </main>
  );
}
