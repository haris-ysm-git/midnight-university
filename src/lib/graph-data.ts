import { getAllArticles, getAllTagNotes } from "./content";
import { getHubArticles, getTopicName } from "./backlinks";
import { getTopicCategory, getTopicType, TOPIC_CATEGORIES } from "./topics";

export interface GraphNode {
  id: string;
  name: string;
  type: "article" | "tag";
  category: string;
  color: string;
  degree: number;
  articleId?: string;
  date?: string;
  aliases?: string[];
}

export interface GraphLink {
  source: string;
  target: string;
}

export interface HubNodeData {
  id: string;
  name: string;
  count: number;
  category: string;
  color: string;
  glyph: string;
  x: number;
  y: number;
  articles: Array<{
    id: string;
    title: string;
    date: string;
  }>;
}

export interface GraphDataset {
  nodes: GraphNode[];
  links: GraphLink[];
  hubs: HubNodeData[];
  categories: Array<{
    name: string;
    color: string;
    glyph: string;
  }>;
}

export function getGraphDataset(): GraphDataset {
  const articles = getAllArticles();
  const tagNotes = getAllTagNotes();

  const byId = new Map(articles.map((a) => [a.id, a]));

  // Topics used as tags, then topics that only have a note. Counted as on their own pages.
  const tagged = new Set(articles.flatMap((a) => a.frontmatter.tags.map(getTopicName)));
  const tagMap = new Map<string, Array<{ id: string; title: string; date: string }>>();
  const topicsOf = new Map<string, string[]>(articles.map((a) => [a.id, []]));

  for (const topic of new Set([...tagged, ...tagNotes.map((n) => getTopicName(n.title))])) {
    if (getTopicType(topic) === "label") continue;
    const found = getHubArticles(topic).articles.map((a) => byId.get(a.sourceId)!);
    if (found.length === 0) continue;
    tagMap.set(
      topic,
      found.map((a) => ({ id: a.id, title: a.frontmatter.title_th, date: a.frontmatter.date }))
    );
    if (tagged.has(topic)) for (const a of found) topicsOf.get(a.id)!.push(topic);
  }

  // Build Graph Nodes and Links for Obsidian-style force-graph
  const nodeMap = new Map<string, GraphNode>();
  const links: GraphLink[] = [];

  // 1. Tag nodes
  for (const [tag, taggedArticles] of tagMap.entries()) {
    const cat = getTopicCategory(tag);
    nodeMap.set(tag, {
      id: tag,
      name: tag,
      type: "tag",
      category: cat.name,
      color: cat.color,
      degree: taggedArticles.length,
      aliases: tagNotes.find((n) => n.title === tag)?.aliases,
    });
  }

  // 2. Article nodes and Article -> Tag links
  for (const a of articles) {
    const primaryCat = getTopicCategory(getTopicName(a.frontmatter.tags[0] ?? ""));
    nodeMap.set(a.id, {
      id: a.id,
      name: `${a.id}: ${a.frontmatter.title_th}`,
      type: "article",
      category: primaryCat.name,
      color: primaryCat.color,
      degree: topicsOf.get(a.id)!.length,
      articleId: a.id,
      date: a.frontmatter.date,
    });

    for (const topic of topicsOf.get(a.id)!) links.push({ source: a.id, target: topic });
  }

  const nodes = Array.from(nodeMap.values());

  // Hub list for list-view
  const sortedTags = Array.from(tagMap.entries()).sort((a, b) => b[1].length - a[1].length);
  const hubs: HubNodeData[] = sortedTags.map(([tag, taggedArticles], index) => {
    const cat = getTopicCategory(tag);
    const count = taggedArticles.length;
    return {
      id: tag,
      name: tag,
      count,
      category: cat.name,
      color: cat.color,
      glyph: cat.glyph,
      x: 50,
      y: 50,
      articles: taggedArticles.slice(0, 10),
    };
  });

  // Only groups with a topic on the graph: the rest would filter to nothing
  const used = new Set(links.map((l) => nodeMap.get(l.target)!.category));
  const categories = TOPIC_CATEGORIES.filter((c) => used.has(c.name)).map((c) => ({
    name: c.name,
    color: c.color,
    glyph: c.glyph,
  }));

  return {
    nodes,
    links,
    hubs,
    categories,
  };
}
