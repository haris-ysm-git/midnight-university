"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { RelatedGraph, type RelatedTopic } from "@/components/keyword/related-graph";

const ARTICLES_STEP = 20;
const QUOTES_STEP = 5;

interface KeywordHubClientProps {
  title: string;
  aliases: string[];
  type?: string;
  articles: { id: string; title: string; titleEn: string }[];
  quotes: { id: string; text: string }[];
  related: RelatedTopic[];
  renderedNoteBody?: React.ReactNode;
}

/** How far each list was opened, so Back from an article finds it as it was left. */
const opened = new Map<string, number>();

function useShown(key: string, step: number) {
  const [shown, setShown] = useState(() => opened.get(key) ?? step);
  const more = () => {
    opened.set(key, shown + step);
    setShown(shown + step);
  };
  return [shown, more] as const;
}

function MoreButton({ left, step, onClick }: { left: number; step: number; onClick: () => void }) {
  if (left <= 0) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-6 w-full min-h-[44px] border border-[var(--line)] font-mono text-xs uppercase tracking-wider text-[var(--gold)] hover:border-[var(--gold)] transition-colors cursor-pointer"
    >
      Show {Math.min(step, left)} more · {left} left
    </button>
  );
}

export function KeywordHubClient({
  title,
  aliases,
  type,
  articles,
  quotes,
  related,
  renderedNoteBody,
}: KeywordHubClientProps) {
  const [articlesShown, moreArticles] = useShown(`articles:${title}`, ARTICLES_STEP);
  const [quotesShown, moreQuotes] = useShown(`quotes:${title}`, QUOTES_STEP);
  const titleOf = useMemo(() => new Map(articles.map((a) => [a.id, a.title])), [articles]);

  return (
    <div className="standard-page keyword-page max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <Link
        href="/index-az"
        prefetch={false}
        className="back-button inline-flex items-center gap-2 text-xs font-mono text-[var(--gold)] hover:underline uppercase tracking-wider mb-8"
      >
        <Icon name="back" size={14} /> Back to index
      </Link>

      <div className="page-title mb-10">
        <div className="meta font-mono text-xs text-[var(--gold)] uppercase tracking-widest mb-3">
          Keyword archive · {articles.length} {articles.length === 1 ? "article" : "articles"}
          {type && (
            <span className="ml-2 px-2 py-0.5 border border-[var(--gold)]/40 rounded-xs text-[var(--gold-bright)]">
              {type}
            </span>
          )}
        </div>
        <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-normal text-[var(--text)] tracking-tight mb-4 capitalize">
          {title}
        </h1>
        {aliases.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {aliases.map((alias) => (
              <span
                key={alias}
                className="font-mono text-xs text-[var(--muted)] border border-[var(--line)] px-2.5 py-0.5 rounded-xs"
              >
                aka {alias}
              </span>
            ))}
          </div>
        )}
        <p lang="th" className="font-thai text-lg sm:text-xl text-[var(--secondary)] font-normal leading-relaxed">
          แนวคิดและข้อความที่เชื่อมโยงกันในคลังมหาวิทยาลัยเที่ยงคืน
        </p>
      </div>

      {renderedNoteBody && (
        <div className="my-8 p-6 border border-[var(--line)] bg-[var(--raised)]/40 rounded-xs font-serif text-[var(--text)] leading-relaxed">
          {renderedNoteBody}
        </div>
      )}

      {/* The graph comes first in the page, so it is at the top on phones; wide screens put it on the right. */}
      <div className="keyword-layout">
        <aside className="min-w-0 max-[900.98px]:mt-0! min-[901px]:col-start-2 min-[901px]:row-start-1">
          <h2 className="meta font-mono text-xs uppercase tracking-widest text-[var(--muted)] mb-4">
            Connected topics
          </h2>
          <RelatedGraph topics={related} titleOf={titleOf} />
        </aside>

        <section className="min-w-0 max-[900.98px]:mt-12 min-[901px]:col-start-1 min-[901px]:row-start-1">
          <h2 className="meta font-mono text-xs uppercase tracking-widest text-[var(--muted)] mb-6">
            Related articles ({articles.length})
          </h2>
          {articles.length === 0 ? (
            <div className="p-8 border border-dashed border-[var(--line)] text-center font-mono text-xs text-[var(--muted)]">
              No direct article links recorded for this keyword yet.
            </div>
          ) : (
            <div className="related-grid">
              {articles.slice(0, articlesShown).map((a) => (
                <Link
                  key={a.id}
                  href={`/article/${a.id}`}
                  prefetch={false}
                  className="article-card block p-6 border border-[var(--line)] bg-[var(--raised)] hover:border-[var(--gold)] transition-colors group rounded-xs"
                >
                  <div className="meta font-mono text-xs text-[var(--gold)] tracking-wider mb-2">NO. {a.id}</div>
                  <h3
                    lang="th"
                    className="font-thai text-lg font-medium text-[var(--text)] group-hover:text-[var(--gold-bright)] transition-colors leading-snug mb-2 line-clamp-2"
                  >
                    {a.title}
                  </h3>
                  {a.titleEn && (
                    <em className="font-serif italic text-xs text-[var(--secondary)] block mb-4 truncate">{a.titleEn}</em>
                  )}
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase text-[var(--gold)] mt-auto pt-4 border-t border-[var(--line)]">
                    Read article <Icon name="arrow" size={10} />
                  </span>
                </Link>
              ))}
            </div>
          )}
          <MoreButton left={articles.length - articlesShown} step={ARTICLES_STEP} onClick={moreArticles} />
        </section>
      </div>

      {quotes.length > 0 && (
        <section className="contexts border-t border-[var(--line)] pt-8 mt-16">
          <h2 className="meta font-mono text-xs uppercase tracking-widest text-[var(--muted)] mb-6">
            Mentioned in context ({quotes.length})
          </h2>
          <div className="space-y-6">
            {quotes.slice(0, quotesShown).map((q) => (
              <blockquote
                key={q.id}
                lang="th"
                className="p-6 border-l-2 border-[var(--gold)] bg-[var(--raised)]/40 rounded-r-xs font-serif italic text-base sm:text-lg text-[var(--secondary)] leading-relaxed"
              >
                &ldquo;{q.text}&rdquo;
                <cite className="font-mono text-xs text-[var(--muted)] not-italic block mt-3 uppercase tracking-wider">
                  <Link href={`/article/${q.id}`} prefetch={false} className="text-[var(--gold)] hover:underline mr-2">
                    NO. {q.id}
                  </Link>
                  · {titleOf.get(q.id)}
                </cite>
              </blockquote>
            ))}
          </div>
          <MoreButton left={quotes.length - quotesShown} step={QUOTES_STEP} onClick={moreQuotes} />
        </section>
      )}
    </div>
  );
}
