import data from "./topics.json";

/** What a topic is. Edit topics.json to move, rename or merge topics; article files stay as written. */
export type TopicType = keyof typeof data.types;

export interface TopicCategory {
  type: TopicType;
  name: string;
  color: string;
  glyph: string;
}

/** The groups readers can browse. "label" (Interview, Lecture...) is left out on purpose. */
export const TOPIC_CATEGORIES: TopicCategory[] = [
  { type: "person", name: "People", color: "#d7a46d", glyph: "●" },
  { type: "place", name: "Places", color: "#a9b77c", glyph: "■" },
  { type: "group", name: "Groups", color: "#8b9dcf", glyph: "✦" },
  { type: "event", name: "Events", color: "#d37d70", glyph: "⬟" },
  { type: "work", name: "Works", color: "#d3bd73", glyph: "⬢" },
  { type: "idea", name: "Ideas", color: "#c29bc8", glyph: "◆" },
  { type: "field", name: "Fields", color: "#71b7ae", glyph: "▲" },
];

const OTHER = { name: "Other", color: "#9a958e", glyph: "○" };

const typeOf = new Map<string, TopicType>(
  (Object.keys(data.types) as TopicType[]).flatMap((type) => data.types[type].map((name) => [name, type] as const))
);

export const topicNamesWithType = Array.from(typeOf.keys());
export const formerNames: Record<string, string> = data.former;
export const addedNames: Record<string, string[]> = data.addNames;
export const removedNames: Record<string, string[]> = data.removeNames;

export function getTopicType(name: string): TopicType | undefined {
  return typeOf.get(name);
}

export function getTopicCategory(name: string): Omit<TopicCategory, "type"> {
  const type = typeOf.get(name);
  return TOPIC_CATEGORIES.find((c) => c.type === type) ?? OTHER;
}
