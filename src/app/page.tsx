import { EndlessScroll } from "@/components/endless-scroll";
import { HOME_INDEX_URL } from "@/lib/home-index";
import { preload } from "react-dom";

export const dynamic = "force-static";

export default function Home() {
  // Fetched alongside the scripts, so the list is there when they start.
  preload(HOME_INDEX_URL, { as: "fetch", crossOrigin: "anonymous" });

  return (
    <div className="h-full bg-[var(--bg)] text-[var(--text)]">
      {/* Hero statement */}
      <div className="text-center py-12 px-5">
        <h1 className="text-4xl font-serif text-[var(--gold)] mb-4">
          Midnight University
        </h1>
        <p className="text-lg text-[var(--secondary)] max-w-3xl mx-auto leading-relaxed">
          กลางวันคือการเริ่มต้นเดินทางไปสู่ความมืด ส่วนกลางคืนคือจุดเริ่มต้นไปสู่ความสว่าง- เที่ยงวันคือจุดที่สว่างสุดแต่จะมืดลง เที่ยงคืนคือจุดที่มืดสุดแต่จะสว่างขึ้น
        </p>


      </div>
      <EndlessScroll />
    </div>
  );
}
