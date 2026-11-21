import { Skeleton } from "@/components/skeleton";
import { LoadingIndicator } from "@/components/loading-indicator";

export default function ArticleLoading() {
  return (
    <div className="min-h-screen bg-[#1A1A1A] pb-32">
      <LoadingIndicator />

      {/* Article header skeleton */}
      <header className="pt-32 pb-16 px-6 md:px-16 max-w-4xl mx-auto border-b border-white/10">
        {/* breadcrumb / back link */}
        <Skeleton className="h-3 w-28 mb-10" />

        {/* Thai title — usually 2 lines */}
        <Skeleton className="h-10 w-full mb-3" />
        <Skeleton className="h-10 w-4/5 mb-6" />

        {/* English subtitle */}
        <Skeleton className="h-5 w-2/3 mb-8" />

        {/* Meta: author · date · tags */}
        <div className="flex flex-wrap gap-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-20" />
        </div>
      </header>

      {/* Body text skeleton */}
      <main className="max-w-4xl mx-auto px-6 md:px-16 mt-14">
        {/* Lead paragraph */}
        <div className="space-y-3 mb-10">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-11/12" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-4/5" />
        </div>

        {/* Second paragraph */}
        <div className="space-y-3 mb-10">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-3/4" />
        </div>

        {/* Section heading */}
        <Skeleton className="h-7 w-56 mb-6 mt-14" />

        {/* Third paragraph */}
        <div className="space-y-3 mb-10">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-11/12" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      </main>
    </div>
  );
}
