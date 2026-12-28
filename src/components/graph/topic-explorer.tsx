"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { GraphNode } from "@/lib/graph-data";
import { topicHref } from "@/lib/slug";

export const RELATED_LIMIT = 10;

interface TopicExplorerProps {
  topics: GraphNode[]; // sorted, biggest first
  articles: GraphNode[];
  category: string | null;
  selected: GraphNode | null; // a topic, or null
  related: Array<[string, number]>; // [topic id, shared article count], biggest first
  articlesOf: (topicId: string) => Set<string> | undefined;
  nodeById: Map<string, any>;
  onSelect: (id: string | null) => void;
}

const title = (name: string) => name.replace(/^\d+:\s*/, "");

export function TopicExplorer({ topics, articles, category, selected, related, articlesOf, nodeById, onSelect }: TopicExplorerProps) {
  const [query, setQuery] = useState("");
  const [trail, setTrail] = useState<string[]>([]);
  const [openPair, setOpenPair] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const list = useMemo(() => {
    if (q) {
      return topics
        .filter((t) => t.name.toLowerCase().includes(q) || t.aliases?.some((a) => a.toLowerCase().includes(q)))
        .slice(0, 12);
    }
    // only topics that lead somewhere are suggested; search still finds the rest
    return topics.filter((t) => articlesOf(t.id)?.size && (!category || t.category === category)).slice(0, 14);
  }, [topics, category, q, articlesOf]);

  const articleHits = useMemo(
    () => (q.length < 2 ? [] : articles.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 6)),
    [articles, q]
  );

  const choose = (id: string | null) => {
    setOpenPair(null);
    setQuery("");
    if (id === null) setTrail([]);
    else if (selected && selected.id !== id) setTrail((t) => [...t.filter((x) => x !== selected.id && x !== id), selected.id].slice(-4));
    onSelect(id);
  };

  const max = related[0]?.[1] || 1;
  const shared = (other: string) => {
    const mine = selected ? articlesOf(selected.id) : undefined;
    const theirs = articlesOf(other);
    if (!mine || !theirs) return [];
    return Array.from(mine).filter((id) => theirs.has(id)).sort();
  };

  return (
    <section className="topic-explorer" aria-label="Explore connections">
      <label className="explorer-search">
        <span>Find a topic, person or article</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && q && list[0]) choose(list[0].id);
          }}
          placeholder="Foucault, ฟูโก, ปัตตานี…"
        />
      </label>

      {(!selected || q) && (
        <>
          <p className="explorer-hint">
            {q ? (list.length ? "Topics" : articleHits.length ? "" : "Nothing found") : "Start with a topic. Then follow its connections."}
          </p>
          <ul className="explorer-chips">
            {list.map((t) => (
              <li key={t.id}>
                <motion.button type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.95 }} onClick={() => choose(t.id)}>
                  <i style={{ background: t.color }} />
                  {t.name} <b>{t.degree}</b>
                </motion.button>
              </li>
            ))}
          </ul>
          {articleHits.length > 0 && (
            <ul className="explorer-articles">
              {articleHits.map((a) => (
                <li key={a.id}>
                  <Link href={`/article/${a.id}`}>
                    <b>{a.id}</b> {title(a.name)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {selected && !q && (
        <>
          <nav className="explorer-trail" aria-label="Topics you visited">
            <button type="button" onClick={() => choose(null)}>All topics</button>
            {trail.map((id) => (
              <button key={id} type="button" onClick={() => choose(id)}>‹ {id}</button>
            ))}
          </nav>

          <AnimatePresence mode="wait">
            <motion.div key={selected.id} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -14 }} transition={{ duration: 0.2 }}>
              <h2>{selected.name}</h2>
              <p className="explorer-hint">
                {articlesOf(selected.id)?.size ? `${articlesOf(selected.id)!.size} articles` : "No tagged articles yet"} ·{" "}
                <Link href={topicHref(selected.id)}>Open its page →</Link>
              </p>
              <h3>{related.length ? "Connected topics (shared articles)" : "No shared articles with other topics"}</h3>
              <ol className="explorer-related">
                {related.map(([id, count], i) => (
                  <li key={id}>
                    <div>
                      <button type="button" className="go" onClick={() => choose(id)}>
                        <motion.i
                          style={{ background: nodeById.get(id)?.color }}
                          initial={{ width: 0 }}
                          animate={{ width: `${(count / max) * 100}%` }}
                          transition={{ duration: 0.45, delay: i * 0.03 }}
                        />
                        <span>{id}</span>
                      </button>
                      <button
                        type="button"
                        className="count"
                        aria-expanded={openPair === id}
                        aria-label={`Show the ${count} articles shared with ${id}`}
                        onClick={() => setOpenPair(openPair === id ? null : id)}
                      >
                        {count} {openPair === id ? "▴" : "▾"}
                      </button>
                    </div>
                    <AnimatePresence initial={false}>
                      {openPair === id && (
                        <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
                          {shared(id).slice(0, 8).map((a) => (
                            <li key={a}>
                              <Link href={`/article/${a}`}>
                                <b>{a}</b> {title(nodeById.get(a)?.name || a)}
                              </Link>
                            </li>
                          ))}
                          {count > 8 && <li className="explorer-hint">and {count - 8} more</li>}
                        </motion.ul>
                      )}
                    </AnimatePresence>
                  </li>
                ))}
              </ol>
            </motion.div>
          </AnimatePresence>
        </>
      )}
    </section>
  );
}
