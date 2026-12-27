"use client";

import React, { useState, useMemo, useRef, useCallback, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { GraphDataset, GraphNode, GraphLink } from "@/lib/graph-data";
import { Icon } from "@/components/icons";
import { Thai } from "@/components/thai";
import { TopicExplorer, RELATED_LIMIT } from "@/components/graph/topic-explorer";

// Dynamically import ForceGraph2D with SSR disabled
const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), {
  ssr: false,
  loading: () => (
    <div className="h-[600px] flex items-center justify-center font-mono text-xs text-[var(--gold)] uppercase tracking-widest">
      Initializing Knowledge Graph...
    </div>
  ),
});

interface GraphPageClientProps {
  dataset: GraphDataset;
}


const MAX_ARTICLES_PER_HUB = 60;
const TOP_TOPICS = 50; // how many topics the graph starts with
const LOOSE_CELL = { w: 110, h: 46 }; // room for one unlinked topic and its name
const radiusOf = (n: any, scale: number) =>
  (n.type === "article" ? 3.2 : Math.max(3.5, Math.min(16, Math.sqrt(n.degree + 1) * 0.95))) * scale;
const ease = (k: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
const cleanName = (s: string) => s.replace(/^\d+:\s*/, "");

export function GraphPageClient({ dataset }: GraphPageClientProps) {
  const { nodes: rawNodes, links: rawLinks, hubs, categories } = dataset;

  const fgRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 1000, height: 600 });

  // State
  const [hoverNode, setHoverNode] = useState<GraphNode | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [repelStrength, setRepelStrength] = useState(-140);
  const [linkDistance, setLinkDistance] = useState(45);
  const [nodeScale, setNodeScale] = useState(1.0);
  const [localGraphHops, setLocalGraphHops] = useState<number | null>(null); // null = global, 1-3 = local
  const [isListView, setIsListView] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [expanded, setExpanded] = useState<string[]>([]); // hub ids whose articles are shown
  const [pinned, setPinned] = useState<string[]>([]); // article ids shown regardless of cap
  const [revealCount, setRevealCount] = useState(0); // grow-in: how many hubs are visible
  const [animating, setAnimating] = useState(true);
  const [showAll, setShowAll] = useState(false); // false = only the biggest topics
  const fitPending = useRef(true); // fit the view once the layout settles, unless the reader moved it
  const [replayKey, setReplayKey] = useState(0);

  // Resize canvas to container
  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        setDimensions({
          width: containerRef.current.clientWidth,
          height: Math.max(520, Math.min(780, window.innerHeight - 260)),
        });
      }
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    if (containerRef.current) observer.observe(containerRef.current);
    window.addEventListener("resize", updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, [isListView]);

  // Stable node objects (the graph library writes x/y into them, so they must persist)
  const allNodes = useMemo(() => rawNodes.map((n) => ({ ...n }) as any), [rawNodes]);
  const nodeById = useMemo(() => new Map<string, any>(allNodes.map((n) => [n.id, n])), [allNodes]);

  const hubNodes = useMemo(
    () => allNodes.filter((n) => n.type === "tag").sort((a, b) => b.degree - a.degree),
    [allNodes]
  );
  const linkedIds = useMemo(
    () => new Set(rawLinks.map((l: any) => (typeof l.target === "object" ? l.target.id : l.target))),
    [rawLinks]
  );
  const linkedHubs = useMemo(() => hubNodes.filter((n) => linkedIds.has(n.id)), [hubNodes, linkedIds]);
  const wide = dimensions.width >= dimensions.height;
  const baseHubs = useMemo(() => {
    if (activeCategory) return linkedHubs.filter((n) => n.category === activeCategory);
    return showAll ? linkedHubs : linkedHubs.slice(0, TOP_TOPICS);
  }, [linkedHubs, activeCategory, showAll]);
  const hubRank = useMemo(() => new Map<string, number>(hubNodes.map((n, i) => [n.id, i])), [hubNodes]);

  // Adjacency (article <-> hub) over the full graph
  const adjacencyMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const node of rawNodes) map.set(node.id, new Set());
    for (const link of rawLinks) {
      const src = typeof link.source === "object" ? (link.source as any).id : link.source;
      const tgt = typeof link.target === "object" ? (link.target as any).id : link.target;
      if (map.has(src) && map.has(tgt)) {
        map.get(src)!.add(tgt);
        map.get(tgt)!.add(src);
      }
    }
    return map;
  }, [rawNodes, rawLinks]);

  // Hub <-> hub links: hubs that share articles sit near each other
  const { coLinks, relatedOf } = useMemo(() => {
    const counts = new Map<string, number>();
    const tagsOf = new Map<string, string[]>();
    for (const n of rawNodes) {
      if (n.type !== "article") continue;
      tagsOf.set(n.id, []);
    }
    for (const l of rawLinks) {
      const a = typeof l.source === "object" ? (l.source as any).id : l.source;
      const t = typeof l.target === "object" ? (l.target as any).id : l.target;
      tagsOf.get(a)?.push(t);
    }
    for (const tags of tagsOf.values()) {
      for (let i = 0; i < tags.length; i++)
        for (let j = i + 1; j < tags.length; j++) {
          const k = tags[i] < tags[j] ? `${tags[i]}\u0000${tags[j]}` : `${tags[j]}\u0000${tags[i]}`;
          counts.set(k, (counts.get(k) || 0) + 1);
        }
    }
    const perHub = new Map<string, Array<[string, number]>>();
    for (const [k, w] of counts) {
      const [a, b] = k.split("\u0000");
      if (!perHub.has(a)) perHub.set(a, []);
      if (!perHub.has(b)) perHub.set(b, []);
      perHub.get(a)!.push([b, w]);
      perHub.get(b)!.push([a, w]);
    }
    const keep = new Set<string>();
    for (const [a, list] of perHub) {
      list.sort((x, y) => y[1] - x[1]);
      for (const [b] of list.filter((x) => x[1] >= 2).slice(0, 4)) keep.add(a < b ? `${a}\u0000${b}` : `${b}\u0000${a}`);
    }
    const links = Array.from(keep).map((k) => {
      const [a, b] = k.split("\u0000");
      return { source: a, target: b, kind: "co", w: counts.get(k) || 1 };
    });
    return { coLinks: links, relatedOf: perHub };
  }, [rawNodes, rawLinks]);

  const selectedTopic = selectedNode?.type === "tag" ? selectedNode : null;
  const related = useMemo(
    () => (selectedTopic ? (relatedOf.get(selectedTopic.id) || []).slice(0, RELATED_LIMIT) : []),
    [selectedTopic, relatedOf]
  );

  const coNeighbors = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const l of coLinks) {
      if (!m.has(l.source)) m.set(l.source, new Set());
      if (!m.has(l.target)) m.set(l.target, new Set());
      m.get(l.source)!.add(l.target);
      m.get(l.target)!.add(l.source);
    }
    return m;
  }, [coLinks]);

  // Fit everything in view now, and again when the layout has settled
  const fitView = useCallback((ms = 700) => {
    fgRef.current?.zoomToFit(ms, wide ? 85 : 60);
    // a few nodes would otherwise fill the canvas with huge dots
    setTimeout(() => fgRef.current?.zoom() > 2 && fgRef.current.zoom(2, 300), ms + 50);
  }, [wide]);

  // Grow-in: reveal hubs a few at a time, biggest first
  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const total = baseHubs.length;
    fitPending.current = true;
    if (reduce) {
      setRevealCount(total);
      setAnimating(false);
      return;
    }
    setRevealCount(0);
    setAnimating(true);
    const step = Math.max(6, Math.ceil(total / 14));
    let shown = 0;
    const timer = setInterval(() => {
      shown = Math.min(total, shown + step);
      setRevealCount(shown);
      if (shown >= total) {
        clearInterval(timer);
        setTimeout(() => {
          if (fitPending.current) fitView(900);
        }, 900);
        setTimeout(() => setAnimating(false), 2200);
      }
    }, 170);
    return () => clearInterval(timer);
  }, [baseHubs, replayKey, fitView]);

  // BFS local graph node IDs (kept from the old behaviour)
  const localNodeIds = useMemo(() => {
    if (!selectedNode || localGraphHops === null) return null;
    const visited = new Set<string>([selectedNode.id]);
    let currentQueue = [selectedNode.id];
    for (let hop = 0; hop < localGraphHops; hop++) {
      const nextQueue: string[] = [];
      for (const id of currentQueue) {
        const neighbors = adjacencyMap.get(id);
        if (neighbors) {
          for (const n of neighbors) {
            if (!visited.has(n)) {
              visited.add(n);
              nextQueue.push(n);
            }
          }
        }
      }
      currentQueue = nextQueue;
    }
    return visited;
  }, [selectedNode, localGraphHops, adjacencyMap]);

  // What is on screen right now
  const filteredData = useMemo(() => {
    const now = typeof performance !== "undefined" ? performance.now() : 0;
    let visible: any[];
    let visibleLinks: any[];

    if (localNodeIds) {
      visible = allNodes.filter((n) => localNodeIds.has(n.id));
      const ids = new Set(visible.map((n) => n.id));
      visibleLinks = rawLinks
        .map((l) => ({
          source: typeof l.source === "object" ? (l.source as any).id : l.source,
          target: typeof l.target === "object" ? (l.target as any).id : l.target,
          kind: "tag",
        }))
        .filter((l) => ids.has(l.source) && ids.has(l.target));
    } else {
      const hubIds = new Set<string>(baseHubs.slice(0, revealCount).map((n) => n.id));
      // topics the reader asked for are shown even when they are not among the biggest
      if (selectedTopic) for (const id of [selectedTopic.id, ...related.map(([r]) => r)]) hubIds.add(id);
      for (const id of expanded) hubIds.add(id);
      const hubsShown = hubNodes.filter((n) => hubIds.has(n.id));
      const artIds = new Set<string>(pinned);
      for (const h of expanded) {
        let c = 0;
        for (const id of adjacencyMap.get(h) || []) {
          if (c++ >= MAX_ARTICLES_PER_HUB) break;
          artIds.add(id);
        }
      }
      visible = [...hubsShown, ...Array.from(artIds).map((id) => nodeById.get(id)).filter(Boolean)];
      const ids = new Set(visible.map((n) => n.id));
      visibleLinks = coLinks.filter((l) => ids.has(l.source) && ids.has(l.target)).map((l) => ({ ...l }));
      for (const id of artIds) {
        for (const t of adjacencyMap.get(id) || []) {
          if (ids.has(t)) visibleLinks.push({ source: id, target: t, kind: "tag" } as any);
        }
      }
    }

    if (selectedTopic && !localNodeIds) {
      const ids = new Set(visible.map((n) => n.id));
      const end = (x: any) => (typeof x === "object" ? x.id : x);
      const have = new Set(visibleLinks.map((l: any) => `${end(l.source)}|${end(l.target)}`));
      visibleLinks = [...visibleLinks];
      for (const [other, w] of related) {
        if (ids.has(other) && !have.has(`${selectedTopic.id}|${other}`) && !have.has(`${other}|${selectedTopic.id}`))
          visibleLinks.push({ source: selectedTopic.id, target: other, kind: "co", w } as any);
      }
    }

    if (selectedTopic && !localNodeIds) {
      const keep = new Set<string>([selectedTopic.id, ...related.map(([id]) => id), ...pinned]);
      if (expanded.includes(selectedTopic.id)) for (const id of Array.from(adjacencyMap.get(selectedTopic.id) || []).slice(0, MAX_ARTICLES_PER_HUB)) keep.add(id);
      visible = visible.filter((n) => keep.has(n.id));
      const end = (v: any) => (typeof v === "object" ? v.id : v);
      visibleLinks = visibleLinks.filter((l: any) => keep.has(end(l.source)) && keep.has(end(l.target)));
    }

    if (activeCategory && !selectedTopic) {
      visible = visible.filter((n) => n.category === activeCategory);
      const ids = new Set(visible.map((n) => n.id));
      visibleLinks = visibleLinks.filter((l) => ids.has(l.source) && ids.has(l.target));
    }

    // Topics with no line to anything on screen: the layout parks these in rows below the rest
    const linked = new Set<string>();
    for (const l of visibleLinks as any[]) for (const v of [l.source, l.target]) linked.add(typeof v === "object" ? v.id : v);
    for (const n of visible) n.__loose = n.type === "tag" && !linked.has(n.id);

    // Remember when each node first appeared (for the fade/grow animation) and
    // let new articles bloom out from the hub they belong to.
    for (const n of visible) {
      if (n.__t0 === undefined) {
        n.__t0 = now;
        if (n.type === "article" && typeof n.x !== "number") {
          const hub = Array.from(adjacencyMap.get(n.id) || [])
            .map((id) => nodeById.get(id))
            .find((h) => h && typeof h.x === "number");
          if (hub) {
            n.x = hub.x + (Math.random() - 0.5) * 12;
            n.y = hub.y + (Math.random() - 0.5) * 12;
          }
        }
      }
    }

    return { nodes: visible, links: visibleLinks };
  }, [allNodes, nodeById, hubNodes, baseHubs, revealCount, expanded, pinned, activeCategory, localNodeIds, adjacencyMap, coLinks, rawLinks, selectedTopic, related]);

  // Keep the canvas redrawing while things are animating, then let it rest
  useEffect(() => {
    setAnimating(true);
    const t = setTimeout(() => {
      if (revealCount >= baseHubs.length) setAnimating(false);
    }, 1400);
    return () => clearTimeout(t);
  }, [filteredData, revealCount, baseHubs.length]);

  // Forces: spread nodes out, never let bubbles overlap, park unlinked topics
  useEffect(() => {
    if (isListView) return; // the canvas is rebuilt on return, and needs these again
    let retry: ReturnType<typeof setTimeout>;
    const r = (n: any) => radiusOf(n, nodeScale);
    const repel = repelStrength * (filteredData.nodes.length > 100 ? 0.6 : 2.2);
    const node = (v: any) => (typeof v === "object" ? v : nodeById.get(v));

    const spread: any = (alpha: number) => {
      for (const n of spread.nodes) {
        if (n.__loose) continue;
        // pull harder across the short side, so the layout takes the shape of its box
        n.vx -= n.x * (wide ? 0.03 : 0.07) * alpha;
        n.vy -= n.y * (wide ? 0.08 : 0.06) * alpha;
      }
    };
    spread.nodes = [];
    spread.initialize = (ns: any[]) => { spread.nodes = ns.filter((n) => !n.__loose); };

    // Runs on positions, after the other forces, so it holds even when the layout is nearly still
    const collide: any = () => {
      const ns = collide.nodes;
      for (let i = 0; i < ns.length; i++)
        for (let j = i + 1; j < ns.length; j++) {
          const a = ns[i], b = ns[j];
          const gap = a.type === "article" || b.type === "article" ? 3 : 26;
          const min = r(a) + r(b) + gap;
          const dx = b.x - a.x || 0.01, dy = b.y - a.y || 0.01;
          if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
          const d = Math.hypot(dx, dy);
          if (d >= min) continue;
          const push = ((min - d) / d) * 0.4;
          a.x -= dx * push; a.y -= dy * push;
          b.x += dx * push; b.y += dy * push;
        }
    };
    collide.nodes = [];
    collide.initialize = (ns: any[]) => { collide.nodes = ns.filter((n) => !n.__loose); };

    const park: any = () => {
      const { loose, rest } = park;
      if (!loose.length) return;
      let left = 0, right = 0, bottom = -Infinity;
      for (const n of rest) {
        left = Math.min(left, n.x); right = Math.max(right, n.x); bottom = Math.max(bottom, n.y + r(n));
      }
      const cols = Math.min(loose.length, Math.max(Math.ceil(Math.sqrt(loose.length * 0.6)), Math.floor((right - left) / LOOSE_CELL.w), 1));
      const top = rest.length ? bottom + 60 : (-Math.ceil(loose.length / cols) * LOOSE_CELL.h) / 2;
      loose.forEach((n: any, i: number) => {
        n.x = (left + right) / 2 + ((i % cols) - (cols - 1) / 2) * LOOSE_CELL.w;
        n.y = top + Math.floor(i / cols) * LOOSE_CELL.h;
        n.vx = n.vy = 0;
      });
    };
    park.loose = []; park.rest = [];
    park.initialize = (ns: any[]) => {
      park.loose = ns.filter((n) => n.__loose);
      park.rest = ns.filter((n) => !n.__loose);
    };

    const apply = () => {
      const fg = fgRef.current;
      if (!fg) { retry = setTimeout(apply, 100); return; }
      fg.d3Force("charge")?.strength((n: any) => (n.__loose ? 0 : n.type === "article" ? repelStrength * 0.15 : repel));
      fg.d3Force("link")?.distance((l: any) => r(node(l.source)) + r(node(l.target)) + linkDistance * (l.kind === "co" ? 1.1 : 0.5));
      fg.d3Force("link")?.strength((l: any) => (l.kind === "co" ? Math.min(0.3, 0.08 + 0.01 * (l.w || 1)) : 0.7));
      fg.d3Force("center", null); // the pull below centres the graph; this one would drag the parked rows along
      fg.d3Force("gravity", spread);
      fg.d3Force("collide", collide);
      fg.d3Force("park", park);
      fg.d3ReheatSimulation();
    };
    apply();
    return () => clearTimeout(retry);
  }, [repelStrength, linkDistance, nodeScale, filteredData, nodeById, wide, isListView]);

  // When hops changes and no node is selected, auto-select the most-connected node
  useEffect(() => {
    if (localGraphHops !== null && !selectedNode) {
      const top = hubNodes[0];
      if (top) setSelectedNode(top);
    }
  }, [localGraphHops, hubNodes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open a node: hubs bloom out their articles, articles pin themselves under their hub
  const focusNode = useCallback(
    (node: any, fly = true) => {
      setSelectedNode(node);
      if (node.type === "tag") {
        setExpanded((e) => (e.includes(node.id) ? e : [...e, node.id]));
      } else {
        setPinned((p) => (p.includes(node.id) ? p : [...p, node.id]));
        const hubId = Array.from(adjacencyMap.get(node.id) || [])
          .sort((a, b) => (hubRank.get(a) ?? 1e9) - (hubRank.get(b) ?? 1e9))[0];
        if (hubId) setExpanded((e) => (e.includes(hubId) ? e : [...e, hubId]));
      }
      if (!fly) return;
      if (node.type === "tag") {
        fitPending.current = true;
        setTimeout(() => fitView(), 600);
      } else {
        fitPending.current = false;
        setTimeout(() => {
          const live = nodeById.get(node.id);
          if (live && typeof live.x === "number" && fgRef.current) {
            fgRef.current.centerAt(live.x, live.y, 900);
            fgRef.current.zoom(3, 900);
          }
        }, 350);
      }
    },
    [adjacencyMap, hubRank, nodeById, fitView]
  );

  const selectTopic = useCallback(
    (id: string | null) => {
      setExpanded([]);
      setPinned([]);
      const node = id ? nodeById.get(id) : null;
      setSelectedNode(node || null);
      fitPending.current = true;
      setTimeout(() => fitView(), 500);
    },
    [nodeById, fitView]
  );

  // Search: Enter spotlights the best match (hubs first)
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    const matches = allNodes.filter(
      (n) => n.name.toLowerCase().includes(q) || (n.type === "tag" && n.id.toLowerCase().includes(q))
    );
    const best =
      matches.filter((n) => n.type === "tag").sort((a, b) => b.degree - a.degree)[0] ||
      matches.sort((a, b) => a.name.length - b.name.length)[0];
    if (best) focusNode(best);
  };

  const resetView = () => {
    setSelectedNode(null);
    setExpanded([]);
    setPinned([]);
    setSearchQuery("");
    setLocalGraphHops(null);
    setActiveCategory(null);
    setShowAll(false);
    fitPending.current = true;
    setTimeout(() => fitView(), 450);
  };

  // Which nodes stay lit when something is selected
  const focusIds = useMemo(() => {
    if (!selectedNode || localNodeIds) return null;
    const s = new Set<string>([selectedNode.id]);
    for (const id of adjacencyMap.get(selectedNode.id) || []) s.add(id);
    for (const [id] of related) s.add(id);
    return s;
  }, [selectedNode, localNodeIds, adjacencyMap, related]);

  // Node drawing
  const nodeCanvasObject = useCallback(
    (node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const isHovered = hoverNode && hoverNode.id === node.id;
      const isNeighbor = hoverNode && (adjacencyMap.get(hoverNode.id)?.has(node.id) || coNeighbors.get(hoverNode.id)?.has(node.id));
      const isSelected = selectedNode && selectedNode.id === node.id;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch = !!q && node.name.toLowerCase().includes(q);
      const inFocus = !focusIds || focusIds.has(node.id);

      const isDimmed =
        (hoverNode && !isHovered && !isNeighbor) ||
        (!hoverNode && selectedNode && !inFocus) ||
        (!hoverNode && !selectedNode && q && !matchesSearch);

      // grow-in animation: scale and fade from 0 on first appearance
      const age = typeof performance !== "undefined" && node.__t0 !== undefined ? (performance.now() - node.__t0) / 650 : 1;
      const k = ease(age);
      ctx.globalAlpha = k;

      const isArticle = node.type === "article";
      const baseR = radiusOf(node, nodeScale);
      const radius = baseR * (0.35 + 0.65 * k);

      ctx.beginPath();
      ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI, false);

      if (isArticle) {
        if (isDimmed) {
          ctx.strokeStyle = "rgba(120,120,120,0.18)";
        } else if (isSelected || isHovered) {
          ctx.fillStyle = "rgba(227,197,143,0.35)";
          ctx.fill();
          ctx.strokeStyle = "#E3C58F";
        } else {
          ctx.fillStyle = `${node.color}30`;
          ctx.fill();
          ctx.strokeStyle = node.color || "#C9A87C";
        }
        ctx.lineWidth = (isSelected || isHovered ? 2 : 1.2) / globalScale;
        ctx.stroke();
      } else {
        if (isDimmed) {
          ctx.fillStyle = "rgba(100,100,100,0.22)";
        } else if (isSelected || isHovered) {
          ctx.fillStyle = "#E3C58F";
        } else {
          ctx.fillStyle = node.color || "#C9A87C";
        }
        ctx.fill();
        if (isSelected || isHovered || matchesSearch) {
          ctx.lineWidth = 2 / globalScale;
          ctx.strokeStyle = isSelected ? "#C9A87C" : "rgba(227,197,143,0.8)";
          ctx.stroke();
        }
      }

      ctx.globalAlpha = 1;
    },
    [hoverNode, selectedNode, searchQuery, adjacencyMap, coNeighbors, nodeScale, focusIds]
  );

  // Names go on top of every bubble, most important first; one that would cover
  // another name or bubble is moved to another side, or left out until you zoom in.
  const drawLabels = useCallback(
    (ctx: CanvasRenderingContext2D, scale: number) => {
      const now = performance.now();
      const q = searchQuery.trim().toLowerCase();
      const forced = (n: any) => n.id === hoverNode?.id || n.id === selectedNode?.id;
      const wanted = filteredData.nodes
        .filter((n: any) => {
          if (typeof n.x !== "number") return false;
          if (forced(n)) return true;
          if (hoverNode && !adjacencyMap.get(hoverNode.id)?.has(n.id) && !coNeighbors.get(hoverNode.id)?.has(n.id)) return false;
          if (q && !selectedNode && !n.name.toLowerCase().includes(q)) return false;
          return n.type === "tag" || scale > 2.6 || (!!focusIds?.has(n.id) && scale > 1.6);
        })
        .sort((a: any, b: any) => Number(forced(b)) - Number(forced(a)) || (hubRank.get(a.id) ?? 1e9) - (hubRank.get(b.id) ?? 1e9));

      const size = 12 / scale, pad = 3 / scale, h = size + 2 * pad;
      ctx.font = `${size}px 'IBM Plex Sans Thai', sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const placed: number[][] = [];
      const fg = fgRef.current;
      if (!fg) return;
      const from = fg.screen2GraphCoords(0, 0), to = fg.screen2GraphCoords(dimensions.width, dimensions.height);

      for (const n of wanted) {
        const full = cleanName(n.name);
        const text = full.length > 26 ? full.slice(0, 24) + "…" : full;
        const w = ctx.measureText(text).width + 2 * pad;
        const r = radiusOf(n, nodeScale) + pad / 2;
        const side = r + w / 2, up = r + h / 2, slant = r * 0.7;
        const spots = [
          [n.x, n.y + up], [n.x, n.y - up], [n.x + side, n.y], [n.x - side, n.y],
          [n.x + slant + w / 2, n.y + slant + h / 2], [n.x - slant - w / 2, n.y + slant + h / 2],
          [n.x + slant + w / 2, n.y - slant - h / 2], [n.x - slant - w / 2, n.y - slant - h / 2],
        ];
        const clear = ([x, y]: number[]) =>
          x - w / 2 >= from.x && x + w / 2 <= to.x && y - h / 2 >= from.y && y + h / 2 <= to.y &&
          placed.every(([px, py, pw]) => Math.abs(x - px) >= (w + pw) / 2 || Math.abs(y - py) >= h);
        const covers = ([x, y]: number[]) =>
          filteredData.nodes.reduce((sum: number, o: any) => {
            if (o === n || typeof o.x !== "number") return sum;
            const dx = Math.max(0, Math.abs(o.x - x) - w / 2), dy = Math.max(0, Math.abs(o.y - y) - h / 2);
            return sum + Math.max(0, radiusOf(o, nodeScale) - Math.hypot(dx, dy));
          }, 0);
        const free = (p: number[]) => clear(p) && covers(p) === 0;
        // the biggest topics, and those tied to the chosen one, may cover a small bubble rather than go unnamed
        const major = n.type === "tag" && ((hubRank.get(n.id) ?? 1e9) < 15 || !!(selectedNode && focusIds?.has(n.id)));
        const spot = spots.find(free) ?? (major ? spots.filter(clear).sort((a, b) => covers(a) - covers(b))[0] : null) ?? (forced(n) ? spots[0] : null);
        if (!spot) continue;
        placed.push([spot[0], spot[1], w]);
        ctx.globalAlpha = ease((now - (n.__t0 ?? 0)) / 650);
        ctx.fillStyle = "rgba(21,21,20,0.85)";
        ctx.fillRect(spot[0] - w / 2, spot[1] - h / 2, w, h);
        ctx.fillStyle = n.id === selectedNode?.id ? "#C9A87C" : "#ECE8E1";
        ctx.fillText(text, spot[0], spot[1]);
      }
      ctx.globalAlpha = 1;
    },
    [filteredData, hoverNode, selectedNode, searchQuery, adjacencyMap, coNeighbors, nodeScale, focusIds, hubRank, dimensions]
  );


  return (
    <div className="graph-page standard-page max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* ══ HEADER ══════════════════════════════════════════════════════════ */}
      <div className="title-row flex flex-col sm:flex-row sm:items-end justify-between border-b border-[var(--line)] pb-6 mb-6 gap-4">
        <div className="page-title">
          <div className="meta font-mono text-xs text-[var(--gold)] uppercase tracking-widest mb-2">
            Obsidian-style Network · {filteredData.nodes.length} of {rawNodes.length} nodes shown · {expanded.length} hub{expanded.length === 1 ? "" : "s"} open
          </div>
          <h1 className="font-serif text-3xl sm:text-5xl font-normal text-[var(--text)] tracking-tight">
            Knowledge Graph
          </h1>
          <p className="font-thai text-sm sm:text-base text-[var(--secondary)] mt-1">
            <Thai>เครือข่ายความสัมพันธ์ระหว่างแนวคิด บุคคล สถานที่ และบทความในคลัง</Thai>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => { resetView(); setReplayKey((k) => k + 1); }}
            className="outline-button whitespace-nowrap flex items-center gap-1.5 border border-[var(--line)] px-3 py-1.5 font-mono text-xs text-[var(--gold)] hover:border-[var(--gold)] uppercase tracking-wider"
          >
            ↻ Replay
          </button>
          <button
            type="button"
            onClick={resetView}
            className="outline-button whitespace-nowrap flex items-center gap-1.5 border border-[var(--line)] px-3 py-1.5 font-mono text-xs text-[var(--gold)] hover:border-[var(--gold)] uppercase tracking-wider"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={() => setShowSettings(!showSettings)}
            className="outline-button whitespace-nowrap flex items-center gap-1.5 border border-[var(--line)] px-3 py-1.5 font-mono text-xs text-[var(--gold)] hover:border-[var(--gold)] uppercase tracking-wider"
          >
            <Icon name="settings" size={13} /> Physics
          </button>
          <button
            type="button"
            onClick={() => { fitPending.current = true; setIsListView(!isListView); }}
            className="outline-button whitespace-nowrap flex items-center gap-1.5 border border-[var(--line)] px-3 py-1.5 font-mono text-xs text-[var(--gold)] hover:border-[var(--gold)] uppercase tracking-wider"
          >
            <Icon name={isListView ? "graph" : "list"} size={13} />
            {isListView ? "Graph view" : "List view"}
          </button>
        </div>
      </div>

      {/* ══ CONTROLS BAR ════════════════════════════════════════════════════ */}
      <div className="graph-controls flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-4 mb-6">
        {/* Category Filters */}
        <div className="category-filters flex flex-wrap gap-1.5">
          <button
            type="button"
            className={`px-2.5 py-1 font-mono text-xs uppercase tracking-wider border rounded-xs transition-colors ${
              activeCategory === null
                ? "bg-[var(--gold)] text-[var(--bg)] border-[var(--gold)] font-medium"
                : "border-[var(--line)] text-[var(--muted)] hover:border-[var(--gold)]"
            }`}
            onClick={() => setActiveCategory(null)}
          >
            All
          </button>
          {categories.map((c) => (
            <button
              key={c.name}
              type="button"
              className={`px-2.5 py-1 font-mono text-xs uppercase tracking-wider border rounded-xs transition-colors flex items-center gap-1 ${
                activeCategory === c.name
                  ? "bg-[var(--gold)] text-[var(--bg)] border-[var(--gold)] font-medium"
                  : "border-[var(--line)] text-[var(--secondary)] hover:border-[var(--gold)]"
              }`}
              onClick={() => setActiveCategory(activeCategory === c.name ? null : c.name)}
            >
              <span style={{ color: activeCategory === c.name ? "var(--bg)" : c.color }}>{c.glyph}</span>
              {c.name}
            </button>
          ))}
        </div>

      </div>

      {/* ══ COLLAPSIBLE PHYSICS & LOCAL GRAPH PANEL ═════════════════════════ */}
      {showSettings && (
        <div className="physics-panel bg-[var(--raised)] border border-[var(--line)] p-4 mb-6 grid grid-cols-1 sm:grid-cols-4 gap-6 rounded-xs">
          <div>
            <label className="block font-mono text-[10px] text-[var(--muted)] uppercase tracking-wider mb-2 flex justify-between">
              <span>Repel Strength</span>
              <b className="text-[var(--gold)]">{repelStrength}</b>
            </label>
            <input
              type="range"
              min="-350"
              max="-30"
              value={repelStrength}
              onChange={(e) => setRepelStrength(parseInt(e.target.value, 10))}
              className="w-full accent-[var(--gold)]"
            />
          </div>

          <div>
            <label className="block font-mono text-[10px] text-[var(--muted)] uppercase tracking-wider mb-2 flex justify-between">
              <span>Link Distance</span>
              <b className="text-[var(--gold)]">{linkDistance}px</b>
            </label>
            <input
              type="range"
              min="20"
              max="120"
              value={linkDistance}
              onChange={(e) => setLinkDistance(parseInt(e.target.value, 10))}
              className="w-full accent-[var(--gold)]"
            />
          </div>

          <div>
            <label className="block font-mono text-[10px] text-[var(--muted)] uppercase tracking-wider mb-2 flex justify-between">
              <span>Node Size</span>
              <b className="text-[var(--gold)]">{nodeScale.toFixed(1)}×</b>
            </label>
            <input
              type="range"
              min="0.4"
              max="2.5"
              step="0.1"
              value={nodeScale}
              onChange={(e) => setNodeScale(parseFloat(e.target.value))}
              className="w-full accent-[var(--gold)]"
            />
          </div>

          <div>
            <label className="block font-mono text-[10px] text-[var(--muted)] uppercase tracking-wider mb-2 flex justify-between">
              <span>Local Graph Hops</span>
              <b className="text-[var(--gold)]">{localGraphHops === null ? "Global" : `${localGraphHops} Hops`}</b>
            </label>
            <div className="flex gap-1">
              <button
                type="button"
                className={`flex-1 py-1 font-mono text-[10px] border ${
                  localGraphHops === null ? "bg-[var(--gold)] text-[var(--bg)] font-bold" : "border-[var(--line)] text-[var(--muted)]"
                }`}
                onClick={() => setLocalGraphHops(null)}
              >
                Off
              </button>
              {[1, 2, 3].map((hop) => (
                <button
                  key={hop}
                  type="button"
                  className={`flex-1 py-1 font-mono text-[10px] border ${
                    localGraphHops === hop ? "bg-[var(--gold)] text-[var(--bg)] font-bold" : "border-[var(--line)] text-[var(--muted)]"
                  }`}
                  onClick={() => setLocalGraphHops(hop)}
                >
                  {hop}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ══ GRAPH CANVAS CONTAINER ══════════════════════════════════════════ */}
      <div className={isListView ? undefined : "explorer-layout"}>
      {!isListView && (
        <TopicExplorer
          topics={hubNodes}
          articles={allNodes.filter((n) => n.type === "article")}
          category={activeCategory}
          selected={selectedTopic}
          related={related}
          articlesOf={(id) => adjacencyMap.get(id)}
          nodeById={nodeById}
          onSelect={selectTopic}
        />
      )}
      {isListView ? (
        /* Accessible List View */
        <div className="graph-list divide-y divide-[var(--line)] border-t border-[var(--line)]">
          {hubs.map((h) => (
            <div key={h.id} className="py-4 hover:bg-[var(--raised)]/40 px-2 transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span style={{ color: h.color }}>{h.glyph}</span>
                  <strong className="font-serif text-lg text-[var(--text)] font-medium">{h.name}</strong>
                  <span className="font-mono text-xs text-[var(--muted)]">({h.count} articles)</span>
                </div>
                <Link
                  href={`/keyword/${encodeURIComponent(h.name)}`}
                  className="font-mono text-xs uppercase text-[var(--gold)] hover:underline"
                >
                  Open Hub →
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="network relative border border-[var(--line)] bg-[var(--sunken)] rounded-xs overflow-hidden"
          style={{ height: `${dimensions.height}px` }}
          onWheel={() => { fitPending.current = false; }}
          onPointerDown={() => { fitPending.current = false; }}
        >

          <ForceGraph2D
            ref={fgRef}
            width={dimensions.width}
            height={dimensions.height}
            graphData={filteredData}
            backgroundColor="var(--sunken, #151514)"
            autoPauseRedraw={!animating}
            nodeCanvasObject={nodeCanvasObject}
            onRenderFramePost={drawLabels}
            nodePointerAreaPaint={(node: any, color, ctx) => {
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(node.x, node.y, radiusOf(node, nodeScale) + 4, 0, 2 * Math.PI, false);
              ctx.fill();
            }}
            linkColor={(link: any) => {
              const s = typeof link.source === "object" ? link.source : nodeById.get(link.source);
              const t = typeof link.target === "object" ? link.target : nodeById.get(link.target);
              const srcId = s?.id, tgtId = t?.id;
              const now = typeof performance !== "undefined" ? performance.now() : 0;
              const age = Math.min(s?.__t0 !== undefined ? (now - s.__t0) / 650 : 1, t?.__t0 !== undefined ? (now - t.__t0) / 650 : 1);
              const fade = ease(age);
              if (hoverNode && (srcId === hoverNode.id || tgtId === hoverNode.id)) {
                return `rgba(227, 197, 143, ${0.75 * fade})`;
              }
              if (selectedNode && (srcId === selectedNode.id || tgtId === selectedNode.id)) {
                return `rgba(227, 197, 143, ${0.55 * fade})`;
              }
              const faint = focusIds ? 0.03 : link.kind === "co" ? Math.min(0.5, 0.16 + 0.012 * (link.w || 1)) : 0.16;
              return `rgba(255, 255, 255, ${faint * fade})`;
            }}
            linkWidth={(link: any) => {
              const srcId = typeof link.source === "object" ? link.source.id : link.source;
              const tgtId = typeof link.target === "object" ? link.target.id : link.target;
              if (hoverNode && (srcId === hoverNode.id || tgtId === hoverNode.id)) return 1.8;
              if (selectedNode && (srcId === selectedNode.id || tgtId === selectedNode.id)) return 1.4;
              return link.kind === "co" ? 0.6 : 0.8;
            }}
            onNodeHover={(node: any) => setHoverNode(node || null)}
            onNodeClick={(node: any) => {
              if (selectedNode && selectedNode.id === node.id && node.type === "tag") {
                // second click on an open hub closes it again
                selectTopic(null);
                return;
              }
              focusNode(node);
            }}
            onBackgroundClick={() => selectedNode && selectTopic(null)}
            onEngineStop={() => {
              if (fitPending.current) fitView(500);
              fitPending.current = false;
            }}
            d3AlphaMin={0.001}
            d3AlphaDecay={0.04}
            d3VelocityDecay={0.35}
          />


          {/* Zoom controls */}
          <div className="absolute top-3 right-3 flex flex-col gap-1 z-20">
            <button
              type="button"
              onClick={() => { const z = fgRef.current?.zoom(); fgRef.current?.zoom(z * 1.4, 300); }}
              className="w-7 h-7 flex items-center justify-center font-mono text-sm text-[var(--gold)] bg-[var(--raised)]/90 border border-[var(--line)] hover:border-[var(--gold)] transition-colors"
              aria-label="Zoom in"
            >+</button>
            <button
              type="button"
              onClick={() => fitView(600)}
              className="w-7 h-7 flex items-center justify-center font-mono text-[8px] text-[var(--muted)] bg-[var(--raised)]/90 border border-[var(--line)] hover:border-[var(--gold)] uppercase tracking-wider transition-colors"
              aria-label="Fit all"
            >fit</button>
            <button
              type="button"
              onClick={() => { const z = fgRef.current?.zoom(); fgRef.current?.zoom(z * 0.7, 300); }}
              className="w-7 h-7 flex items-center justify-center font-mono text-sm text-[var(--gold)] bg-[var(--raised)]/90 border border-[var(--line)] hover:border-[var(--gold)] transition-colors"
              aria-label="Zoom out"
            >−</button>
          </div>

          {/* Node size quick controls */}
          <div className="absolute top-3 left-3 z-20 flex items-start gap-2">
          <div className="max-sm:hidden bg-[var(--raised)]/90 border border-[var(--line)] px-2.5 py-2 flex flex-col gap-1.5">
            <span className="font-mono text-[8px] text-[var(--muted)] uppercase tracking-wider">Dot size</span>
            <div className="flex gap-1 items-center">
              <button type="button" onClick={() => setNodeScale((s) => Math.max(0.4, s - 0.2))}
                className="w-5 h-5 flex items-center justify-center font-mono text-xs text-[var(--gold)] border border-[var(--line)] hover:border-[var(--gold)]">−</button>
              <span className="font-mono text-[9px] text-[var(--gold)] w-7 text-center">{nodeScale.toFixed(1)}×</span>
              <button type="button" onClick={() => setNodeScale((s) => Math.min(2.5, s + 0.2))}
                className="w-5 h-5 flex items-center justify-center font-mono text-xs text-[var(--gold)] border border-[var(--line)] hover:border-[var(--gold)]">+</button>
            </div>
          </div>

          {!activeCategory && !selectedNode && !localNodeIds && linkedHubs.length > TOP_TOPICS && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="min-h-[36px] px-3 font-mono text-[11px] text-[var(--gold)] bg-[var(--raised)]/90 border border-[var(--line)] hover:border-[var(--gold)] transition-colors cursor-pointer"
            >
              {showAll ? `Show top ${TOP_TOPICS}` : `Show all ${linkedHubs.length} topics`}
            </button>
          )}
          </div>

          {/* Selected Node Inspector Drawer */}
          {selectedNode && selectedNode.type === "article" && (
            <aside className="selected-inspector absolute top-4 right-14 z-30 bg-[var(--raised)]/95 border border-[var(--line-strong)] p-4 rounded-xs shadow-xl max-w-sm backdrop-blur-sm animate-in fade-in">
              <div className="flex justify-between items-start gap-4 mb-2">
                <div>
                  <span className="font-mono text-[9px] uppercase tracking-wider text-[var(--gold)]">
                    {selectedNode.type === "article" ? "Article Node" : "Keyword Hub"} · {selectedNode.category}
                  </span>
                  <h3 className="font-serif text-lg font-medium text-[var(--text)] mt-0.5 leading-snug">
                    <Thai>{cleanName(selectedNode.name)}</Thai>
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNode(null)}
                  className="text-[var(--muted)] hover:text-[var(--text)] text-sm"
                  aria-label="Close details"
                >
                  ✕
                </button>
              </div>

              <div className="font-mono text-xs text-[var(--muted)] mb-3">
                {selectedNode.degree} connected relations
              </div>

              <div className="pt-2 border-t border-[var(--line)] flex justify-between items-center">
                {selectedNode.type === "article" ? (
                  <Link
                    href={`/article/${selectedNode.articleId}`}
                    className="font-mono text-xs uppercase text-[var(--gold)] hover:underline flex items-center gap-1 font-medium"
                  >
                    Read Article <Icon name="arrow" size={12} />
                  </Link>
                ) : (
                  <Link
                    href={`/keyword/${encodeURIComponent(selectedNode.id)}`}
                    className="font-mono text-xs uppercase text-[var(--gold)] hover:underline flex items-center gap-1 font-medium"
                  >
                    Open Keyword Hub <Icon name="arrow" size={12} />
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() => setLocalGraphHops(localGraphHops ? null : 1)}
                  className={`font-mono text-[10px] px-2 py-0.5 border ${
                    localGraphHops ? "bg-[var(--gold)] text-[var(--bg)]" : "border-[var(--line)] text-[var(--muted)]"
                  }`}
                >
                  {localGraphHops ? "Local ON" : "Focus Local"}
                </button>
              </div>
            </aside>
          )}

          {/* Navigation Hint */}
          <div className="max-sm:hidden absolute bottom-3 left-3 font-mono text-[9px] uppercase tracking-wider text-[var(--muted)] bg-[var(--sunken)]/80 px-2.5 py-1 border border-[var(--line)] pointer-events-none">
            Click a hub to open its articles · Click again to close · Scroll to zoom · Drag to pan
          </div>
        </div>
      )}
      </div>

      {/* ══ CATEGORY LEGEND ═════════════════════════════════════════════════ */}
      <div className="graph-legend flex flex-wrap gap-6 border-t border-[var(--line)] pt-4 mt-6">
        {categories.map((c) => (
          <span key={c.name} className="flex items-center gap-1.5 font-mono text-xs" style={{ color: c.color }}>
            <span>{c.glyph}</span>
            <i className="not-italic text-[var(--secondary)]">{c.name}</i>
          </span>
        ))}
      </div>
    </div>
  );
}
