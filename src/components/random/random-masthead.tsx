"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Thai } from "@/components/thai";

/** Today in Bangkok: English uppercase + Thai Buddhist date. */
function today(): string {
  const parts = { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" } as const;
  const now = new Date();
  const en = new Intl.DateTimeFormat("en-GB", parts).format(now).toUpperCase();
  const th = new Intl.DateTimeFormat("th-TH-u-ca-buddhist", parts).format(now);
  return `${en} · ${th}`;
}

const never = () => () => {};

export function RandomMasthead({ total, action }: { total: number; action?: ReactNode }) {
  // Empty on the server, so a build date is never shown as today's.
  const date = useSyncExternalStore(never, today, () => "\u00A0");

  return (
    <header className="mb-6">
      <div className="border-y border-[var(--line)] py-2 font-mono text-[11px] text-[var(--muted)] flex flex-wrap items-center justify-center sm:justify-between gap-x-4 gap-y-1">
        <span className="hidden sm:inline">
          <span className="text-[var(--gold)] font-semibold tabular-nums">{total.toLocaleString("en-US")}</span> ARTICLES
        </span>
        <span className="text-[var(--text)] text-center">{date}</span>
        <span className="hidden lg:inline">DIGITAL MEMORIAL ARCHIVE · EST. 1997</span>
      </div>

      <div className="pt-5 pb-4 text-center">
        <h1
          className="font-serif font-bold uppercase text-[clamp(1.75rem,4.4vw,3.5rem)] text-[var(--text)] tracking-[0.04em]"
          style={{ lineHeight: 1.05 }}
        >
          Midnight University
        </h1>
        <p className="mt-2 text-[14px] text-[var(--muted)]">
          <span className="text-[var(--gold)] text-xs">✦</span> <Thai>กลางวันมืด กลางคืนกลับสว่าง</Thai>{" "}
          <span className="text-[var(--gold)] text-xs">✦</span>
        </p>
      </div>

      <div className="border-t-[3px] border-double border-[var(--line-strong)] pt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-[15px] leading-relaxed text-[var(--secondary)] flex-1 min-w-[220px]">
          <Thai>ความคิดที่พบกันโดยบังเอิญในห้องอ่านยามค่ำคืน สุ่มจากทุกเล่มในคลังบทความ</Thai>
        </p>
        {action}
      </div>
    </header>
  );
}
