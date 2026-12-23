import { IndexDirectory } from "@/components/index/index-directory";
import { getAllArticles, getAllTagNotes } from "@/lib/content";

export const dynamic = "force-static";

export default function AZIndexPage() {
  const articles = getAllArticles();
  const tagNotes = getAllTagNotes();
  // The directory only asks whether a text mentions a keyword, so send just the keywords found.
  const listed = articles.map((a) => ({
    ...a,
    content: tagNotes.filter((n) => a.content.includes(n.title)).map((n) => n.title).join("\n"),
  }));

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <IndexDirectory articles={listed} tagNotes={tagNotes} />
    </main>
  );
}
