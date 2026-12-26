// /**
//  * BSTBoard.tsx
//  *
//  * Core gameplay UI for BST Builder.
//  * Renders the chip queue and D3 tree canvas with drag-and-drop.
//  *
//  * What is NOT here (belongs in the page wrapper):
//  *  - Page heading / description
//  *  - Page-level score display in header
//  */

// import {
//   useCallback,
//   useLayoutEffect,
//   useRef,
//   useState,
//   useEffect,
// } from "react";
// import * as d3 from "d3";
// import { motion, AnimatePresence } from "framer-motion";
// import { CheckCircle2, RotateCcw, TreePine } from "lucide-react";
// import Card from "../ui/Card";
// import Button from "../ui/Button";

// // ─── Theme ────────────────────────────────────────────────────────────────────
// const C = {
//   background:  "#060709",
//   panel:       "#0D1130",
//   panelBorder: "#2A3166",
//   node:        "#7FA8FF",
//   gold:        "#FFD36E",
//   teal:        "#6EE7C4",
//   textPrimary: "#E8ECFB",
//   textMuted:   "#9199B5",
//   error:       "#FF6B8A",
// } as const;

// // ─── Mock question data ───────────────────────────────────────────────────────
// const QUESTION_SETS: number[][] = [
//   [50, 30, 70, 20, 40, 60, 80],
//   [45, 25, 65, 15, 35, 55, 75],
//   [10, 50, 30, 70, 20, 60],
// ];

// function pickQuestion(): number[] {
//   return QUESTION_SETS[Math.floor(Math.random() * QUESTION_SETS.length)];
// }

// // ─── BST types & helpers ──────────────────────────────────────────────────────
// interface BSTNode {
//   value: number;
//   left:  BSTNode | null;
//   right: BSTNode | null;
// }

// function bstInsert(root: BSTNode | null, value: number): BSTNode {
//   if (!root) return { value, left: null, right: null };
//   if (value < root.value) return { ...root, left:  bstInsert(root.left,  value) };
//   if (value > root.value) return { ...root, right: bstInsert(root.right, value) };
//   return root;
// }

// function isValidPlacement(
//   root: BSTNode | null,
//   parentValue: number,
//   side: "left" | "right",
//   value: number
// ): boolean {
//   if (!root) return false;
//   if (root.value === parentValue) {
//     if (side === "left")  return value < root.value && root.left  === null;
//     if (side === "right") return value > root.value && root.right === null;
//   }
//   return (
//     isValidPlacement(root.left,  parentValue, side, value) ||
//     isValidPlacement(root.right, parentValue, side, value)
//   );
// }

// function toD3Hierarchy(root: BSTNode) {
//   return d3.hierarchy(root, (d) => {
//     const children: BSTNode[] = [];
//     if (d.left)  children.push(d.left);
//     if (d.right) children.push(d.right);
//     return children.length ? children : null;
//   });
// }

// interface SlotInfo {
//   parentValue: number;
//   side: "left" | "right";
//   x: number;
//   y: number;
// }

// const SVG_W  = 560;
// const SVG_H  = 380;
// const NODE_R = 22;
// const LEVEL_H = 80;

// // ─── Props ────────────────────────────────────────────────────────────────────
// export interface BSTBoardProps {
//   onWin?:   (score: number) => void;
//   onReset?: () => void;
//   /**
//    * When provided the board is running inside GameSessionShell.
//    * Shell controls round transitions; the board's own success overlay
//    * is suppressed.
//    *
//    * correctActions = numbers correctly placed this round
//    * totalActions   = total numbers to place (excluding auto-placed root)
//    */
//   onRoundComplete?: (payload: { correctActions: number; totalActions: number }) => void;
// }

// // ─── Component ────────────────────────────────────────────────────────────────
// export default function BSTBoard({ onWin, onReset, onRoundComplete }: BSTBoardProps) {
//   const [numbers, setNumbers]   = useState<number[]>(() => pickQuestion());
//   const [queue,   setQueue]     = useState<number[]>(() => [...numbers]);
//   const [placed,  setPlaced]    = useState<number[]>([]);
//   const [tree,    setTree]      = useState<BSTNode | null>(null);
//   const [score,   setScore]     = useState(0);
//   const [won,     setWon]       = useState(false);

//   const [dragging,    setDragging]    = useState<number | null>(null);
//   const [hoveredSlot, setHoveredSlot] = useState<SlotInfo | null>(null);
//   const [pulseNode,   setPulseNode]   = useState<number | null>(null);
//   const [errorSlot,   setErrorSlot]   = useState<SlotInfo | null>(null);

//   const svgRef     = useRef<SVGSVGElement>(null);
//   const slotsRef   = useRef<SlotInfo[]>([]);
//   const dragValRef = useRef<number | null>(null);

//   const handleReset = useCallback(() => {
//     const q = pickQuestion();
//     setNumbers(q);
//     setQueue([...q]);
//     setPlaced([]);
//     setTree(null);
//     setScore(0);
//     setWon(false);
//     setDragging(null);
//     setHoveredSlot(null);
//     setPulseNode(null);
//     setErrorSlot(null);
//     onReset?.();
//   }, [onReset]);

//   // Auto-place root
//   useEffect(() => {
//     if (queue.length === numbers.length && queue.length > 0) {
//       const root = queue[0];
//       setTree(bstInsert(null, root));
//       setPlaced([root]);
//       setQueue((q) => q.slice(1));
//     }
//   }, [numbers]);

//   function computeSlots(root: BSTNode | null): SlotInfo[] {
//     if (!root) return [];
//     const slots: SlotInfo[] = [];
//     const hier = toD3Hierarchy(root);
//     const treeLayout = d3.tree<BSTNode>().nodeSize([52, LEVEL_H]);
//     treeLayout(hier as d3.HierarchyNode<BSTNode>);
//     const nodes = (hier as any).descendants() as any[];
//     const minX = Math.min(...nodes.map((n: any) => n.x));
//     const maxX = Math.max(...nodes.map((n: any) => n.x));
//     const offsetX = SVG_W / 2 - (minX + maxX) / 2;
//     const offsetY = 50;
//     hier.each((n: any) => {
//       const d = n.data as BSTNode;
//       const nx = n.x + offsetX;
//       const ny = n.y + offsetY;
//       if (!d.left)  slots.push({ parentValue: d.value, side: "left",  x: nx - 40, y: ny + LEVEL_H });
//       if (!d.right) slots.push({ parentValue: d.value, side: "right", x: nx + 40, y: ny + LEVEL_H });
//     });
//     return slots;
//   }

//   useLayoutEffect(() => {
//     if (!svgRef.current) return;
//     const svg = d3.select(svgRef.current);
//     svg.selectAll("*").remove();

//     const defs = svg.append("defs");
//     const makeGlow = (id: string, color: string, dev: number) => {
//       const f = defs.append("filter").attr("id", id)
//         .attr("x", "-60%").attr("y", "-60%").attr("width", "220%").attr("height", "220%");
//       f.append("feGaussianBlur").attr("in", "SourceGraphic").attr("stdDeviation", dev).attr("result", "blur");
//       f.append("feFlood").attr("flood-color", color).attr("flood-opacity", 0.85).attr("result", "color");
//       f.append("feComposite").attr("in", "color").attr("in2", "blur").attr("operator", "in").attr("result", "glow");
//       const m = f.append("feMerge");
//       m.append("feMergeNode").attr("in", "glow");
//       m.append("feMergeNode").attr("in", "SourceGraphic");
//     };
//     makeGlow("bst-glow-node", C.node, 5);
//     makeGlow("bst-glow-teal", C.teal, 7);
//     makeGlow("bst-glow-gold", C.gold, 7);
//     makeGlow("bst-glow-err",  C.error, 5);

//     if (!tree) return;

//     const hier = toD3Hierarchy(tree);
//     const treeLayout = d3.tree<BSTNode>().nodeSize([52, LEVEL_H]);
//     treeLayout(hier as d3.HierarchyNode<BSTNode>);
//     const allNodes = (hier as any).descendants() as any[];
//     const minX = Math.min(...allNodes.map((n: any) => n.x));
//     const maxX = Math.max(...allNodes.map((n: any) => n.x));
//     const offsetX = SVG_W / 2 - (minX + maxX) / 2;
//     const offsetY = 50;

//     const linkGroup = svg.append("g");
//     hier.links().forEach((link: any) => {
//       linkGroup.append("line")
//         .attr("x1", link.source.x + offsetX).attr("y1", link.source.y + offsetY)
//         .attr("x2", link.target.x + offsetX).attr("y2", link.target.y + offsetY)
//         .attr("stroke", C.panelBorder).attr("stroke-width", 1.5)
//         .attr("opacity", 0.7).attr("stroke-linecap", "round");
//     });

//     const nodeGroup = svg.append("g");
//     allNodes.forEach((n: any) => {
//       const d = n.data as BSTNode;
//       const nx = n.x + offsetX;
//       const ny = n.y + offsetY;
//       const isPulse = d.value === pulseNode;
//       const isRoot  = n.parent === null;
//       const gFilter = isPulse ? "url(#bst-glow-teal)" : isRoot ? "url(#bst-glow-gold)" : "url(#bst-glow-node)";
//       const fill    = isPulse ? C.teal : isRoot ? C.gold : C.node;

//       const g = nodeGroup.append("g").attr("transform", `translate(${nx},${ny})`);
//       if (isRoot) {
//         g.append("circle").attr("r", NODE_R + 5).attr("fill", "none")
//           .attr("stroke", C.gold).attr("stroke-width", 1).attr("opacity", 0.4)
//           .attr("stroke-dasharray", "4 3");
//       }
//       g.append("circle").attr("r", NODE_R).attr("fill", fill).attr("filter", gFilter).attr("opacity", isPulse ? 1 : 0.9);
//       g.append("circle").attr("r", NODE_R - 5).attr("fill", C.panel).attr("opacity", 0.5);
//       g.append("text")
//         .attr("text-anchor", "middle").attr("dominant-baseline", "central")
//         .attr("fill", isPulse ? C.teal : isRoot ? C.gold : C.textPrimary)
//         .attr("font-size", "12px").attr("font-weight", "700")
//         .attr("font-family", "JetBrains Mono, monospace").attr("pointer-events", "none")
//         .text(d.value);
//     });

//     const slots = computeSlots(tree);
//     slotsRef.current = slots;
//     const slotGroup = svg.append("g");
//     slots.forEach((slot) => {
//       const isHovered = hoveredSlot?.parentValue === slot.parentValue && hoveredSlot?.side === slot.side;
//       const isError   = errorSlot?.parentValue === slot.parentValue   && errorSlot?.side === slot.side;
//       const stroke  = isError ? C.error : isHovered ? C.gold : C.panelBorder;
//       const filter  = isHovered ? "url(#bst-glow-gold)" : isError ? "url(#bst-glow-err)" : "none";
//       const opacity = isHovered || isError ? 0.9 : 0.35;
//       slotGroup.append("circle")
//         .attr("cx", slot.x).attr("cy", slot.y).attr("r", NODE_R - 4)
//         .attr("fill", "none").attr("stroke", stroke)
//         .attr("stroke-width", isHovered || isError ? 2 : 1)
//         .attr("stroke-dasharray", isHovered || isError ? "none" : "4 3")
//         .attr("opacity", opacity).attr("filter", filter);
//       slotGroup.append("text")
//         .attr("x", slot.x).attr("y", slot.y)
//         .attr("text-anchor", "middle").attr("dominant-baseline", "central")
//         .attr("fill", isHovered ? C.gold : C.textMuted)
//         .attr("font-size", "10px").attr("font-family", "JetBrains Mono, monospace")
//         .attr("pointer-events", "none").attr("opacity", opacity)
//         .text(slot.side === "left" ? "L" : "R");
//     });
//   }, [tree, hoveredSlot, errorSlot, pulseNode]);

//   const handleChipDragStart = (e: React.DragEvent<HTMLDivElement>, value: number) => {
//     dragValRef.current = value;
//     setDragging(value);
//     e.dataTransfer.effectAllowed = "move";
//     e.dataTransfer.setData("text/plain", String(value));
//   };

//   const handleChipDragEnd = () => {
//     setDragging(null);
//     dragValRef.current = null;
//     setHoveredSlot(null);
//   };

//   const handleSvgDragOver = (e: React.DragEvent<SVGSVGElement>) => {
//     e.preventDefault();
//     e.dataTransfer.dropEffect = "move";
//     const svgEl = svgRef.current;
//     if (!svgEl) return;
//     const rect  = svgEl.getBoundingClientRect();
//     const scaleX = SVG_W / rect.width;
//     const scaleY = SVG_H / rect.height;
//     const px = (e.clientX - rect.left) * scaleX;
//     const py = (e.clientY - rect.top)  * scaleY;
//     const SNAP = 40;
//     let closest: SlotInfo | null = null;
//     let minDist = Infinity;
//     for (const slot of slotsRef.current) {
//       const dist = Math.hypot(px - slot.x, py - slot.y);
//       if (dist < SNAP && dist < minDist) { minDist = dist; closest = slot; }
//     }
//     setHoveredSlot(closest);
//   };

//   const handleSvgDragLeave = () => setHoveredSlot(null);

//   const handleSvgDrop = (e: React.DragEvent<SVGSVGElement>) => {
//     e.preventDefault();
//     const value = dragValRef.current ?? Number(e.dataTransfer.getData("text/plain"));
//     if (!hoveredSlot || isNaN(value)) { setHoveredSlot(null); return; }

//     const valid = isValidPlacement(tree, hoveredSlot.parentValue, hoveredSlot.side, value);

//     if (valid) {
//       const newTree = bstInsert(tree, value);
//       setTree(newTree);
//       setPlaced((p) => [...p, value]);
//       setQueue((q) => q.filter((n) => n !== value));
//       const newScore = score + 10;
//       setScore(newScore);
//       setPulseNode(value);
//       setTimeout(() => setPulseNode(null), 800);
//       const remaining = queue.filter((n) => n !== value);
//       if (remaining.length === 0) {
//         setWon(true);
//         onWin?.(newScore);
//         onRoundComplete?.({
//           correctActions: placed.length, // all placements in this round were valid
//           totalActions:   total,
//         });
//       }
//     } else {
//       setErrorSlot(hoveredSlot);
//       setTimeout(() => setErrorSlot(null), 600);
//     }
//     setHoveredSlot(null);
//     setDragging(null);
//     dragValRef.current = null;
//   };

//   const total = numbers.length - 1;

//   return (
//     <div className="flex flex-col gap-6">
//       {/* Score strip */}
//       <Card className="!p-4 flex items-center justify-between gap-4 flex-wrap">
//         <div className="flex items-center gap-2">
//           <TreePine size={16} className="text-teal" aria-hidden="true" />
//           <span className="text-sm text-textMuted">Numbers placed:</span>
//           <span className="font-mono text-sm font-bold text-textPrimary">
//             {placed.length - 1} <span className="text-textMuted font-normal">/ {total}</span>
//           </span>
//         </div>
//         <div className="flex items-center gap-4">
//           <div className="flex items-center gap-2">
//             <span className="text-sm text-textMuted">Score:</span>
//             <span className="font-mono text-lg font-bold text-gold">{score}</span>
//           </div>
//           <Button variant="secondary" onClick={handleReset} className="gap-1.5 !px-3 !py-1.5 text-xs shrink-0">
//             <RotateCcw size={13} aria-hidden="true" /> Reset
//           </Button>
//         </div>
//       </Card>

//       {/* Chip queue */}
//       <div>
//         <p className="text-xs uppercase tracking-widest text-textMuted mb-3">
//           Drag a number onto a slot
//         </p>
//         <div className="flex flex-wrap gap-3" role="list" aria-label="Numbers to place">
//           {queue.map((value) => (
//             <motion.div
//               key={value}
//               role="listitem"
//               draggable
//               onDragStart={(e) => handleChipDragStart(e as any, value)}
//               onDragEnd={handleChipDragEnd}
//               whileHover={{ scale: 1.08 }}
//               whileTap={{ scale: 0.94 }}
//               animate={dragging === value ? { opacity: 0.4, scale: 0.92 } : { opacity: 1, scale: 1 }}
//               transition={{ type: "spring", stiffness: 380, damping: 22 }}
//               className="flex h-12 w-12 cursor-grab active:cursor-grabbing select-none items-center justify-center rounded-full border border-node bg-panel font-mono text-sm font-bold text-node shadow-[0_0_0_2px_#7FA8FF30,0_0_10px_2px_#7FA8FF30] hover:border-gold hover:text-gold hover:shadow-[0_0_0_2px_#FFD36E30,0_0_12px_3px_#FFD36E30] transition-colors duration-200"
//               aria-label={`Number chip: ${value}`}
//             >
//               {value}
//             </motion.div>
//           ))}
//           {queue.length === 0 && !won && (
//             <span className="text-sm text-textMuted italic">All numbers placed!</span>
//           )}
//         </div>
//       </div>

//       {/* Tree canvas */}
//       <Card className="!p-2 overflow-hidden">
//         {tree ? (
//           <svg
//             ref={svgRef}
//             viewBox={`0 0 ${SVG_W} ${SVG_H}`}
//             className="w-full h-auto"
//             aria-label="Binary search tree visualisation"
//             role="img"
//             onDragOver={handleSvgDragOver}
//             onDragLeave={handleSvgDragLeave}
//             onDrop={handleSvgDrop}
//           />
//         ) : (
//           <div className="flex h-64 w-full items-center justify-center">
//             <p className="text-sm text-textMuted">Place the first number to start the tree</p>
//           </div>
//         )}
//       </Card>

//       {/* Legend */}
//       <div className="flex flex-wrap gap-4 text-xs text-textMuted">
//         {[
//           { color: "bg-gold", label: "Root node"    },
//           { color: "bg-node", label: "Inserted node" },
//           { color: "bg-teal", label: "Just placed"   },
//         ].map(({ color, label }) => (
//           <div key={label} className="flex items-center gap-1.5">
//             <span className={`h-3 w-3 rounded-full ${color}`} aria-hidden="true" />
//             {label}
//           </div>
//         ))}
//         <div className="flex items-center gap-1.5">
//           <span className="inline-flex h-3 w-3 items-center justify-center rounded-full border border-dashed border-textMuted text-[7px] font-bold" aria-hidden="true">L</span>
//           Drop slot (left / right)
//         </div>
//       </div>

//       {/* Success overlay — suppressed when shell drives round transitions */}
//       <AnimatePresence>
//         {won && !onRoundComplete && (
//           <motion.div
//             initial={{ opacity: 0, scale: 0.9, y: 24 }}
//             animate={{ opacity: 1, scale: 1,   y: 0  }}
//             exit={{    opacity: 0, scale: 0.9, y: 24  }}
//             transition={{ type: "spring", stiffness: 260, damping: 22 }}
//             className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/70 backdrop-blur-sm"
//             role="dialog"
//             aria-modal="true"
//             aria-labelledby="bst-success-title"
//           >
//             <Card
//               className="w-full max-w-sm text-center flex flex-col items-center gap-5"
//               style={{
//                 border: `2px solid ${C.teal}`,
//                 boxShadow: `0 0 0 2px rgba(110,231,196,0.2), 0 0 32px 8px rgba(110,231,196,0.15)`,
//               }}
//             >
//               <CheckCircle2 size={48} className="text-teal" aria-hidden="true" />
//               <div>
//                 <h2 id="bst-success-title" className="font-sans text-xl font-bold text-textPrimary">
//                   Valid BST Built!
//                 </h2>
//                 <p className="mt-2 text-sm text-textMuted">
//                   You placed all <span className="font-mono font-semibold text-textPrimary">{total}</span> numbers correctly.
//                 </p>
//                 <p className="mt-1 text-sm text-textMuted">
//                   Final score: <span className="font-mono font-bold text-gold">{score}</span>
//                 </p>
//               </div>
//               <Button variant="primary" onClick={handleReset}>Play again</Button>
//             </Card>
//           </motion.div>
//         )}
//       </AnimatePresence>
//     </div>
//   );
// }


/**
 * BSTBoard.tsx
 *
 * Integrated with Express BST API:
 * - GET  /api/bst/question  -> Fetches a newly generated random question
 * - POST /api/bst/validate  -> Sends step placement to server for validation
 * - POST /api/bst/submit    -> Submits round score/results to server
 */

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  useEffect,
} from "react";
import * as d3 from "d3";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle2,
  GitBranch,
  ListOrdered,
  RotateCcw,
  Route,
  TreePine,
  XCircle,
} from "lucide-react";
import Card from "../ui/Card";
import Button from "../ui/Button";
import { socket } from "../../lib/socket";
import { clearToken, getToken } from "../../lib/auth";

// ─── Theme ────────────────────────────────────────────────────────────────────
const C = {
  background:  "#060709",
  panel:       "#0D1130",
  panelBorder: "#2A3166",
  node:        "#7FA8FF",
  gold:        "#FFD36E",
  teal:        "#6EE7C4",
  textPrimary: "#E8ECFB",
  textMuted:   "#9199B5",
  error:       "#FF6B8A",
} as const;

const SVG_W  = 560;
const SVG_H  = 380;
const NODE_R = 22;
const LEVEL_H = 80;
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

const formatCountdown = (seconds: number) => {
  const safeSeconds = Math.max(0, seconds);
  return `00:${String(safeSeconds).padStart(2, "0")}`;
};

// ─── API Integration Functions ───────────────────────────────────────────────
export interface BSTRoundResponse {
  success?: boolean;
  data?: {
    matchId?: string;
    numbers?: number[];
    deadlineAt?: string;
    gameMode?: BSTGameMode;
    round?: number;
    finalized?: boolean;
    completed?: boolean;
    xpAwarded?: boolean;
    score?: number;
    attempts?: number;
  };
}

type BSTQuestionData = NonNullable<BSTRoundResponse["data"]> & {
  matchId: string;
  numbers: number[];
  deadlineAt: string;
};

export interface ValidateResponse {
  valid: boolean;
  message?: string;
}

// // 1. GET /question
// async function fetchBSTQuestion(round: number): Promise<number[]> {
//   const res = await fetch(`${API_BASE}/api/bst/question?round=${round}`);
//   if (!res.ok) throw new Error(`Failed to fetch question: ${res.statusText}`);
//   const data: BSTRoundResponse = await res.json();
//   const sequence = data.numbers || data.sequence || [];
//   if (sequence.length === 0) throw new Error("API returned an empty question sequence.");
//   return sequence;
// }

// // 2. POST /validate
// async function validatePlacementAPI(
//   parentValue: number,
//   side: "left" | "right",
//   value: number
// ): Promise<boolean> {
//   try {
//     const res = await fetch(`${API_BASE}/api/bst/validate`, {
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({ parentValue, side, value }),
//     });
//     if (!res.ok) return false;
//     const data: ValidateResponse = await res.json();
//     return data.valid;
//   } catch {
//     // Fallback to client-side rule validation if offline
//     return true; 
//   }
// }

// // 3. POST /submit
// async function submitScoreAPI(score: number, round: number) {
//   try {
//     await fetch(`${API_BASE}/api/bst/submit`, {
//       method: "POST",
//       headers: { "Content-Type": "application/json" },
//       body: JSON.stringify({ score, round }),
//     });
//   } catch (err) {
//     console.error("Failed to submit score:", err);
//   }
// }
// 1. GET /api/games/bst/question
async function fetchBSTQuestion(
  round: number,
  requestId: string,
  gameMode?: Exclude<BSTGameMode, "construct">
): Promise<BSTQuestionData> {
  const params = new URLSearchParams({ round: String(round), requestId });
  if (gameMode) params.set("mode", gameMode);
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/games/bst/question?${params}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (res.status === 401 && gameMode) {
    clearToken();
    window.location.assign("/login");
    throw new Error("Your session expired. Log in again to save BST XP.");
  }
  const json: BSTRoundResponse | null = await res.json().catch(() => null);
  if (!res.ok || json?.success !== true || !json.data) {
    throw new Error(`Failed to fetch question (${res.status})`);
  }
  const { matchId, numbers, deadlineAt } = json.data;
  if (typeof matchId !== "string" || !Array.isArray(numbers) || numbers.length === 0 ||
    typeof deadlineAt !== "string") {
    throw new Error("API returned an invalid question.");
  }
  return { ...json.data, matchId, numbers, deadlineAt };
}

interface BSTTraversalQuestion {
  matchId: string;
  numbers: number[];
  deadlineAt: string;
  finalized: boolean;
  completed: boolean;
  xpAwarded: boolean;
  score: number;
  attempts: number;
}

interface BSTTraversalSubmission {
  correct: boolean;
  finalized: boolean;
  xpAwarded: boolean;
  score: number;
  attempts: number;
  totalXP: number;
  xpToday: number;
}

async function fetchBSTTraversalQuestion(
  mode: Exclude<BSTGameMode, "construct">,
  round: number,
  requestId: string
): Promise<BSTTraversalQuestion> {
  const data = await fetchBSTQuestion(round, requestId, mode);
  if (!data.matchId || !data.numbers || !data.deadlineAt) {
    throw new Error("Server returned an invalid traversal question.");
  }
  return {
    matchId: data.matchId,
    numbers: data.numbers,
    deadlineAt: data.deadlineAt,
    finalized: data.finalized ?? false,
    completed: data.completed ?? false,
    xpAwarded: data.xpAwarded ?? false,
    score: data.score ?? 0,
    attempts: data.attempts ?? 0,
  };
}

async function submitBSTTraversalAnswer(
  matchId: string,
  answer?: number[],
  skip = false,
  placed: number[] = [],
  attempts = 0
): Promise<BSTTraversalSubmission> {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/games/bst/submit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      matchId,
      answer,
      skip,
      completed: !skip,
      placed,
      attempts,
    }),
  });
  if (res.status === 401) {
    clearToken();
    window.location.assign("/login");
    throw new Error("Your session expired. Log in again to save BST XP.");
  }
  const payload = await res.json().catch(() => null) as
    | {
        success?: boolean;
        message?: string;
        data?: Partial<BSTTraversalSubmission> & { completed?: boolean };
      }
    | null;
  if (!res.ok || payload?.success !== true || !payload.data) {
    throw new Error(payload?.message || `Failed to submit traversal answer (${res.status})`);
  }
  return {
    correct: payload.data.correct ?? payload.data.completed === true,
    finalized: payload.data.finalized ?? true,
    xpAwarded: payload.data.xpAwarded ?? (payload.data.score ?? 0) > 0,
    score: payload.data.score ?? 0,
    attempts: payload.data.attempts ?? attempts,
    totalXP: payload.data.totalXP ?? 0,
    xpToday: payload.data.xpToday ?? 0,
  };
}

// 2. POST /api/games/bst/validate
async function validatePlacementAPI(
  parentValue: number,
  side: "left" | "right",
  value: number,
  matchId?: string | null
): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/games/bst/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matchId, parentValue, side, value }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.valid ?? data.success ?? true;
  } catch {
    return true; 
  }
}

// 3. POST /api/games/bst/submit
async function submitScoreAPI(
  matchId: string | null,
  completed: boolean,
  placed: number[],
  attempts: number
): Promise<{ score: number; completed: boolean; accuracy: number }> {
  if (!matchId) {
    throw new Error("Cannot submit BST score: matchId is missing.");
  }

  const token = getToken();
  const res = await fetch(`${API_BASE}/api/games/bst/submit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ matchId, completed, placed, attempts }),
  });

  const payload = await res.json().catch(() => null) as
    | { success?: boolean; message?: string; data?: { score?: number; completed?: boolean; accuracy?: number } }
    | null;

  if (!res.ok || payload?.success !== true) {
    throw new Error(payload?.message || `Failed to submit BST score: ${res.status}`);
  }
  return {
    score: payload.data?.score ?? 0,
    completed: payload.data?.completed === true,
    accuracy: payload.data?.accuracy ?? 0,
  };
}
// ─── Helper Types & Functions ────────────────────────────────────────────────
interface BSTNode {
  value: number;
  left:  BSTNode | null;
  right: BSTNode | null;
}

type BSTGameMode = "construct" | "inorder" | "preorder" | "postorder";
type TraversalFeedback = { correct: boolean; message: string };

const BST_SESSION_ROUNDS = 4;
const BST_MODE_STORAGE_KEY = "algomind.bst.solo-mode";
const BST_TRAVERSAL_SESSION_KEY = "algomind.bst.traversal-session";

function readStoredGameMode(): BSTGameMode | null {
  const storedMode = window.sessionStorage.getItem(BST_MODE_STORAGE_KEY);
  return storedMode === "construct" || storedMode === "inorder" ||
    storedMode === "preorder" || storedMode === "postorder"
    ? storedMode
    : null;
}

function parseTraversalAnswer(input: string): number[] | null {
  const values = input.split(",").map((value) => value.trim());
  if (values.some((value) => !/^-?\d+$/.test(value))) return null;
  const parsed = values.map(Number);
  return parsed.every(Number.isSafeInteger) ? parsed : null;
}

function getTraversalValues(
  root: BSTNode | null,
  mode: Exclude<BSTGameMode, "construct">
): number[] {
  if (!root) return [];
  const left = getTraversalValues(root.left, mode);
  const right = getTraversalValues(root.right, mode);
  if (mode === "inorder") return [...left, root.value, ...right];
  if (mode === "preorder") return [root.value, ...left, ...right];
  return [...left, ...right, root.value];
}

function getTraversalRequestId(mode: Exclude<BSTGameMode, "construct">, round: number): string {
  let sessionId = window.sessionStorage.getItem(BST_TRAVERSAL_SESSION_KEY);
  if (!sessionId) {
    sessionId = crypto.randomUUID();
    window.sessionStorage.setItem(BST_TRAVERSAL_SESSION_KEY, sessionId);
  }
  const requestKey = `algomind.bst.traversal-request.${sessionId}.${mode}.${round}`;
  let requestId = window.sessionStorage.getItem(requestKey);
  if (!requestId) {
    requestId = crypto.randomUUID();
    window.sessionStorage.setItem(requestKey, requestId);
  }
  return requestId;
}

function bstInsert(root: BSTNode | null, value: number): BSTNode {
  if (!root) return { value, left: null, right: null };
  if (value < root.value) return { ...root, left:  bstInsert(root.left,  value) };
  if (value > root.value) return { ...root, right: bstInsert(root.right, value) };
  return root;
}

function isValidPlacementClient(
  root: BSTNode | null,
  parentValue: number,
  side: "left" | "right",
  value: number
): boolean {
  if (!root) return false;
  if (root.value === parentValue) {
    if (side === "left")  return value < root.value && root.left  === null;
    if (side === "right") return value > root.value && root.right === null;
  }
  return (
    isValidPlacementClient(root.left,  parentValue, side, value) ||
    isValidPlacementClient(root.right, parentValue, side, value)
  );
}

function toD3Hierarchy(root: BSTNode) {
  return d3.hierarchy(root, (d) => {
    const children: BSTNode[] = [];
    if (d.left)  children.push(d.left);
    if (d.right) children.push(d.right);
    return children.length ? children : null;
  });
}

interface SlotInfo {
  parentValue: number;
  side: "left" | "right";
  x: number;
  y: number;
}

export interface BSTBoardProps {
  onWin?:           (score: number) => void;
  onReset?:         () => void;
  onRoundComplete?: (payload: { correctActions: number; totalActions: number; completed?: boolean; matchId?: string; score?: number; accuracy?: number; attempts?: number }) => void;
  onRoundTimerChange?: (seconds: number) => void;
  round?:           number;
  roomId?:          string;
  mode?:            "solo" | "live";
  onRoundChange?:   (round: number) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function BSTBoard({
  onWin,
  onReset,
  onRoundComplete,
  onRoundTimerChange,
  round = 1,
  roomId,
  mode = "solo",
  onRoundChange,
}: BSTBoardProps) {
  const [bstGameMode, setBSTGameMode] = useState<BSTGameMode | null>(() => {
    if (mode === "live") return "construct";
    return round > 1 ? readStoredGameMode() : null;
  });
  const [numbers,   setNumbers]   = useState<number[]>([]);
  const [queue,     setQueue]     = useState<number[]>([]);
  const [placed,    setPlaced]    = useState<number[]>([]);
  const [tree,      setTree]      = useState<BSTNode | null>(null);
  const [score,     setScore]     = useState(0);
  const [won,       setWon]       = useState(false);
  const [loading,   setLoading]   = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [matchId, setMatchId] = useState<string | null>(null);
  const [roundRemainingSeconds, setRoundRemainingSeconds] = useState(60);
  const [dragging,    setDragging]    = useState<number | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<SlotInfo | null>(null);
  const [pulseNode,   setPulseNode]   = useState<number | null>(null);
  const [errorSlot,   setErrorSlot]   = useState<SlotInfo | null>(null);
  const [matchEndsAt, setMatchEndsAt] = useState<number | null>(null);
  const [moveFeedback, setMoveFeedback] = useState<string | null>(null);
  const [traversalInput, setTraversalInput] = useState("");
  const [traversalFeedback, setTraversalFeedback] = useState<TraversalFeedback | null>(null);
  const [traversalSubmitError, setTraversalSubmitError] = useState<string | null>(null);
  const [traversalSubmitting, setTraversalSubmitting] = useState(false);
  const [traversalAttempts, setTraversalAttempts] = useState(0);
  const [traversalCorrect, setTraversalCorrect] = useState(false);
  const [traversalScore, setTraversalScore] = useState(0);
  const [opponentProgress, setOpponentProgress] = useState<{ username?: string; correctCount: number; attempts: number; accuracy: number; nextExpectedIndex: number; finished: boolean } | null>(null);
  const [matchFinished, setMatchFinished] = useState(false);
  const [matchCountdownMs, setMatchCountdownMs] = useState<number | null>(null);
  const [clockNow, setClockNow] = useState<number>(Date.now());

  const svgRef     = useRef<SVGSVGElement>(null);
  const slotsRef   = useRef<SlotInfo[]>([]);
  const dragValRef = useRef<number | null>(null);
  const roundRequestIdRef = useRef(crypto.randomUUID());
  const placedRef = useRef<number[]>([]);
  const roundDeadlineRef = useRef<number | null>(null);
  const roundFinalizedRef = useRef(false);
  const roundAttemptsRef = useRef(0);

  const setupRound = useCallback((nums: number[]) => {
    if (!nums || nums.length === 0) return;
    const root = nums[0];
    const remaining = nums.slice(1);
    setNumbers(nums);
    setQueue(remaining);
    placedRef.current = [root];
    setPlaced([root]);
    setTree({ value: root, left: null, right: null });
    setWon(false);
    setDragging(null);
    setHoveredSlot(null);
    setPulseNode(null);
    setErrorSlot(null);
    setLoading(false);
  }, []);

  const loadQuestionFromAPI = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { numbers, matchId: id, deadlineAt } = await fetchBSTQuestion(round, roundRequestIdRef.current);
      if (!id || !deadlineAt) throw new Error("BST round did not include an authoritative deadline.");
      setMatchId(id);
      const deadlineMs = Date.parse(deadlineAt);
      if (!Number.isFinite(deadlineMs)) throw new Error("BST round deadline is invalid.");
      roundDeadlineRef.current = deadlineMs;
      roundFinalizedRef.current = false;
      roundAttemptsRef.current = 0;
      setRoundRemainingSeconds(60);
      onRoundTimerChange?.(60);
      setupRound(numbers);
    } catch (err: any) {
      setLoadError(err.message || "Failed to load question from API.");
      setLoading(false);
    }
  }, [round, setupRound]);

  const loadTraversalQuestion = useCallback(async (selectedMode: Exclude<BSTGameMode, "construct">) => {
    setLoading(true);
    setLoadError(null);
    try {
      const question = await fetchBSTTraversalQuestion(
        selectedMode,
        round,
        getTraversalRequestId(selectedMode, round)
      );
      if (!question.matchId || !Array.isArray(question.numbers) || question.numbers.length < 2) {
        throw new Error("Server returned an invalid traversal question.");
      }
      const deadlineMs = Date.parse(question.deadlineAt);
      if (!Number.isFinite(deadlineMs)) {
        throw new Error("Server returned an invalid traversal deadline.");
      }
      setMatchId(question.matchId);
      setNumbers(question.numbers);
      roundDeadlineRef.current = deadlineMs;
      roundFinalizedRef.current = question.finalized;
      roundAttemptsRef.current = question.attempts;
      const remainingSeconds = Math.max(0, Math.min(60, Math.ceil((deadlineMs - Date.now()) / 1000)));
      setRoundRemainingSeconds(remainingSeconds);
      onRoundTimerChange?.(remainingSeconds);
      setTree(question.numbers.reduce<BSTNode | null>(
        (currentTree, value) => bstInsert(currentTree, value),
        null
      ));
      setTraversalInput("");
      setTraversalAttempts(question.attempts);
      setTraversalScore(question.score);
      setTraversalCorrect(question.completed && question.finalized && question.xpAwarded);
      setTraversalFeedback(question.finalized
        ? {
            correct: question.completed && question.xpAwarded,
            message: question.completed
              ? question.xpAwarded
                ? "This round was already completed and its XP was saved."
                : "This round needs XP confirmation. Submit the correct sequence to safely retry."
              : "This round was already finished without a correct answer.",
          }
        : null);
      setTraversalSubmitError(null);
      setLoading(false);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Failed to load traversal question.");
      setLoading(false);
    }
  }, [round, onRoundTimerChange]);

  const selectGameMode = useCallback((selectedMode: BSTGameMode) => {
    window.sessionStorage.setItem(BST_MODE_STORAGE_KEY, selectedMode);
    if (selectedMode !== "construct" && round === 1) {
      window.sessionStorage.setItem(BST_TRAVERSAL_SESSION_KEY, crypto.randomUUID());
    }
    setTraversalInput("");
    setTraversalFeedback(null);
    setTraversalSubmitError(null);
    setTraversalAttempts(0);
    setTraversalCorrect(false);
    setTraversalScore(0);
    setTree(null);
    setLoading(true);
    setBSTGameMode(selectedMode);
  }, [round]);

  useEffect(() => {
    if (mode !== "live" || !matchEndsAt) return;
    const id = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [mode, matchEndsAt]);

  // ── Solo Mode: load Construct Tree rounds from the existing BST API ─────────
  useEffect(() => {
    if (mode !== "solo" || !bstGameMode) return;
    if (bstGameMode === "construct") {
      void loadQuestionFromAPI();
    } else {
      void loadTraversalQuestion(bstGameMode);
    }
  }, [round, mode, bstGameMode, loadQuestionFromAPI, loadTraversalQuestion]);

  useEffect(() => {
    if (mode !== "solo" || !bstGameMode) return;

    const tick = () => {
      const deadline = roundDeadlineRef.current;
      if (!deadline || roundFinalizedRef.current) return;

      const remainingMs = deadline - Date.now();
      const remainingSeconds = Math.max(0, Math.min(60, Math.ceil(remainingMs / 1000)));
      setRoundRemainingSeconds(remainingSeconds);
      onRoundTimerChange?.(remainingSeconds);

      if (remainingMs > 0) return;

      roundFinalizedRef.current = true;
      if (bstGameMode !== "construct") {
        if (!matchId) {
          roundFinalizedRef.current = false;
          return;
        }
        setTraversalSubmitting(true);
        void submitBSTTraversalAnswer(matchId, undefined, true, [], roundAttemptsRef.current)
          .then((result) => {
            roundFinalizedRef.current = true;
            onRoundComplete?.({
              correctActions: 0,
              totalActions: 1,
              completed: false,
              matchId,
              score: 0,
              attempts: result.attempts,
            });
          })
          .catch((error) => {
            roundFinalizedRef.current = false;
            setTraversalSubmitError(error instanceof Error
              ? `${error.message} Retrying round finalization.`
              : "Couldn't finalize the expired round. Retrying.");
          })
          .finally(() => {
            setTraversalSubmitting(false);
          });
        return;
      }

      void submitScoreAPI(matchId, false, placedRef.current.slice(1), roundAttemptsRef.current)
        .then((result) => onRoundComplete?.({
          correctActions: 0,
          totalActions: 0,
          completed: false,
          matchId: matchId ?? undefined,
          score: result.score,
          accuracy: result.accuracy,
          attempts: roundAttemptsRef.current,
        }))
        .catch((error) => {
        console.error("Failed to finalize expired BST round:", error);
      });
    };

    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [mode, bstGameMode, matchId, onRoundComplete, onRoundTimerChange]);

  // ── Live Mode: Socket Event Listeners ──────────────────────────────────────
  useEffect(() => {
    if (mode !== "live") return;

    const applyMatchStart = (data: { sequence?: number[]; numbers?: number[]; startedAt?: number; endsAt?: number; timeoutMs?: number; roomId?: string; gameType?: string }) => {
      const seq = data.sequence ?? data.numbers;
      if (!seq || seq.length === 0) return;

      setMatchEndsAt(data.endsAt ?? (data.startedAt && data.timeoutMs ? data.startedAt + data.timeoutMs : null));
      setMatchCountdownMs(data.timeoutMs ?? null);
      setMatchFinished(false);
      setMoveFeedback(null);
      setOpponentProgress(null);
      setupRound(seq);
      onRoundChange?.(1);
    };

    const applyRoundStart = (data: { sequence?: number[]; round?: number }) => {
      if (!data.sequence || data.sequence.length === 0) return;
      setMatchFinished(false);
      setMoveFeedback(null);
      setupRound(data.sequence);
      onRoundChange?.(data.round ?? 1);
    };

    const applyRoundState = (data: { sequence?: number[]; round?: number; startedAt?: number; endsAt?: number; timeoutMs?: number }) => {
      if (!data.sequence || data.sequence.length === 0) return;
      setMatchEndsAt(data.endsAt ?? (data.startedAt && data.timeoutMs ? data.startedAt + data.timeoutMs : null));
      setMatchCountdownMs(data.timeoutMs ?? null);
      setMatchFinished(false);
      setMoveFeedback(null);
      setOpponentProgress(null);
      setupRound(data.sequence);
      onRoundChange?.(data.round ?? 1);
    };

    const applyProgress = (data: { roomId?: string; gameType?: string; players?: Array<{ socketId?: string; username?: string; correctCount?: number; attempts?: number; accuracy?: number; nextExpectedIndex?: number; finished?: boolean }> }) => {
      if (!data.players) return;
      const player = data.players.find((entry) => entry.socketId !== socket.id);
      if (!player) return;
      setOpponentProgress({
        username: player.username,
        correctCount: player.correctCount ?? 0,
        attempts: player.attempts ?? 0,
        accuracy: player.accuracy ?? 0,
        nextExpectedIndex: player.nextExpectedIndex ?? 0,
        finished: player.finished ?? false,
      });
    };

    const applyMoveResult = (data: { valid?: boolean; reason?: string; detail?: string; finished?: boolean; expectedValue?: number; nextExpectedIndex?: number; correctCount?: number; attempts?: number }) => {
      if (!data || typeof data.valid === "undefined") return;

      if (!data.valid) {
        if (typeof data.attempts === "number") roundAttemptsRef.current = data.attempts;
        setMoveFeedback(data.detail ?? data.reason ?? "Invalid move.");
        setErrorSlot(null);
        return;
      }

      if (typeof data.attempts === "number") roundAttemptsRef.current = data.attempts;

      const value = data.expectedValue;
      if (typeof value === "number") {
        setTree((current) => current ? bstInsert(current, value) : current);
        setPlaced((current) => {
          const next = current.includes(value) ? current : [...current, value];
          placedRef.current = next;
          return next;
        });
        setQueue((current) => current.filter((entry) => entry !== value));
        setScore((data.correctCount ?? 0) * 10);
      }

      setMoveFeedback(data.finished ? "You finished the BST!" : `Placed ${value ?? "next value"}.`);
      setPulseNode(value ?? null);
      setTimeout(() => setPulseNode(null), 800);
      if (data.finished) {
        setWon(true);
        setMoveFeedback("Round complete. Waiting for the next round…");
      }
    };

    const applyMatchEnd = (data: { reason?: string; winnerSocketId?: string | null; results?: Array<{ socketId?: string; username?: string | null; correctCount?: number; attempts?: number; accuracy?: number; completed?: boolean }> }) => {
      const myResult = data.results?.find((entry) => entry.socketId === socket.id);
      const winnerIsMe = data.winnerSocketId === socket.id;
      const isTie = data.winnerSocketId === null || data.reason === "timeout" && myResult && data.results?.some((entry) => entry.socketId !== socket.id && entry.correctCount === myResult.correctCount && entry.accuracy === myResult.accuracy);
      setMatchFinished(true);
      setMoveFeedback(isTie ? "Match ended in a tie." : winnerIsMe ? "You won the match!" : data.reason === "disconnect" ? "Your opponent disconnected." : "Match finished.");
    };

    socket.on("bst_match_start", applyMatchStart);
    socket.on("bst_round_start", applyRoundStart);
    socket.on("bst_round_state", applyRoundState);
    socket.on("bst_progress", applyProgress);
    socket.on("bst_move_result", applyMoveResult);
    socket.on("bst_match_end", applyMatchEnd);

    // The match_start event can fire on the invitation/join route before
    // this board mounts. Fetch the active round explicitly after listeners
    // are installed so late-mounted boards still receive a sequence.
    socket.emit("request_bst_round_state", { roomId });

    return () => {
      socket.off("bst_match_start", applyMatchStart);
      socket.off("bst_round_start", applyRoundStart);
      socket.off("bst_round_state", applyRoundState);
      socket.off("bst_progress", applyProgress);
      socket.off("bst_move_result", applyMoveResult);
      socket.off("bst_match_end", applyMatchEnd);
    };
  }, [mode, onRoundChange, setupRound]);

  const handleReset = useCallback(() => {
    setScore(0);
    onReset?.();
    if (mode === "solo" && bstGameMode === "construct") {
      loadQuestionFromAPI();
    }
  }, [onReset, mode, bstGameMode, loadQuestionFromAPI]);

  const handleTraversalSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (traversalCorrect || traversalSubmitting || roundFinalizedRef.current) return;

    const submitted = parseTraversalAnswer(traversalInput);
    if (!submitted) {
      setTraversalFeedback({
        correct: false,
        message: "Enter every node as a comma-separated integer.",
      });
      return;
    }
    const expected = bstGameMode && bstGameMode !== "construct"
      ? getTraversalValues(tree, bstGameMode)
      : [];
    const correct = submitted.length === expected.length &&
      submitted.every((value, index) => value === expected[index]);
    if (!correct) {
      const nextAttempts = traversalAttempts + 1;
      setTraversalAttempts(nextAttempts);
      roundAttemptsRef.current = nextAttempts;
      setTraversalFeedback({
        correct: false,
        message: "Not quite. Review the tree and try again, or continue to the next round.",
      });
      return;
    }
    if (!matchId) {
      setTraversalSubmitError("This traversal round is missing its server ID. Reload the round to retry.");
      return;
    }

    setTraversalSubmitting(true);
    setTraversalSubmitError(null);
    try {
      const result = await submitBSTTraversalAnswer(
        matchId,
        submitted,
        false,
        numbers.slice(1),
        traversalAttempts + 1
      );
      setTraversalAttempts(result.attempts);
      roundAttemptsRef.current = result.attempts;
      setTraversalScore(result.score);
      roundFinalizedRef.current = result.finalized;
      if (result.correct && result.finalized && result.xpAwarded) {
        setTraversalCorrect(true);
        setTraversalFeedback({ correct: true, message: `Correct traversal! ${result.score} XP saved.` });
      } else if (result.correct && result.finalized) {
        setTraversalSubmitError("The answer is correct, but XP was not confirmed as saved. Retry the same answer.");
      } else if (result.finalized) {
        setTraversalCorrect(false);
        setTraversalFeedback({
          correct: false,
          message: "This round is already finished. No XP was awarded.",
        });
      } else {
        setTraversalCorrect(false);
        setTraversalFeedback({
          correct: false,
          message: "Not quite. Review the tree and try again, or continue to the next round.",
        });
      }
    } catch (error) {
      setTraversalSubmitError(error instanceof Error
        ? `${error.message} Your answer is still here; you can safely retry.`
        : "Couldn't save your answer. Your answer is still here; you can safely retry.");
    } finally {
      setTraversalSubmitting(false);
    }
  };

  const advanceTraversalRound = async () => {
    if (!matchId || traversalSubmitting) return;
    roundFinalizedRef.current = true;
    setTraversalSubmitting(true);
    setTraversalSubmitError(null);
    try {
      const result = traversalCorrect
        ? { score: traversalScore, attempts: traversalAttempts }
        : await submitBSTTraversalAnswer(matchId, undefined, true, [], traversalAttempts);
      onRoundComplete?.({
        correctActions: traversalCorrect ? 1 : 0,
        totalActions: 1,
        completed: traversalCorrect,
        matchId,
        score: result.score,
        attempts: result.attempts,
      });
    } catch (error) {
      roundFinalizedRef.current = traversalCorrect;
      setTraversalSubmitError(error instanceof Error
        ? `${error.message} Please retry before leaving this round.`
        : "Couldn't finalize this round. Please retry before leaving.");
    } finally {
      setTraversalSubmitting(false);
    }
  };

  function computeSlots(root: BSTNode | null): SlotInfo[] {
    if (!root) return [];
    const slots: SlotInfo[] = [];
    const hier = toD3Hierarchy(root);
    const treeLayout = d3.tree<BSTNode>().nodeSize([52, LEVEL_H]);
    treeLayout(hier as d3.HierarchyNode<BSTNode>);
    const nodes = (hier as any).descendants() as any[];
    const minX = Math.min(...nodes.map((n: any) => n.x));
    const maxX = Math.max(...nodes.map((n: any) => n.x));
    const offsetX = SVG_W / 2 - (minX + maxX) / 2;
    const offsetY = 50;
    hier.each((n: any) => {
      const d = n.data as BSTNode;
      const nx = n.x + offsetX;
      const ny = n.y + offsetY;
      if (!d.left)  slots.push({ parentValue: d.value, side: "left",  x: nx - 40, y: ny + LEVEL_H });
      if (!d.right) slots.push({ parentValue: d.value, side: "right", x: nx + 40, y: ny + LEVEL_H });
    });
    return slots;
  }

  useLayoutEffect(() => {
    if (!svgRef.current || !tree) return;
    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const defs = svg.append("defs");
    const makeGlow = (id: string, color: string, dev: number) => {
      const f = defs.append("filter").attr("id", id)
        .attr("x", "-60%").attr("y", "-60%").attr("width", "220%").attr("height", "220%");
      f.append("feGaussianBlur").attr("in", "SourceGraphic").attr("stdDeviation", dev).attr("result", "blur");
      f.append("feFlood").attr("flood-color", color).attr("flood-opacity", 0.85).attr("result", "color");
      f.append("feComposite").attr("in", "color").attr("in2", "blur").attr("operator", "in").attr("result", "glow");
      const m = f.append("feMerge");
      m.append("feMergeNode").attr("in", "glow");
      m.append("feMergeNode").attr("in", "SourceGraphic");
    };
    makeGlow("bst-glow-node", C.node, 5);
    makeGlow("bst-glow-teal", C.teal, 7);
    makeGlow("bst-glow-gold", C.gold, 7);
    makeGlow("bst-glow-err",  C.error, 5);

    const hier = toD3Hierarchy(tree);
    const treeLayout = d3.tree<BSTNode>().nodeSize([52, LEVEL_H]);
    treeLayout(hier as d3.HierarchyNode<BSTNode>);
    const allNodes = (hier as any).descendants() as any[];
    const minX = Math.min(...allNodes.map((n: any) => n.x));
    const maxX = Math.max(...allNodes.map((n: any) => n.x));
    const offsetX = SVG_W / 2 - (minX + maxX) / 2;
    const offsetY = 50;

    const linkGroup = svg.append("g");
    hier.links().forEach((link: any) => {
      linkGroup.append("line")
        .attr("x1", link.source.x + offsetX).attr("y1", link.source.y + offsetY)
        .attr("x2", link.target.x + offsetX).attr("y2", link.target.y + offsetY)
        .attr("stroke", C.panelBorder).attr("stroke-width", 1.5)
        .attr("opacity", 0.7).attr("stroke-linecap", "round");
    });

    const nodeGroup = svg.append("g");
    allNodes.forEach((n: any) => {
      const d = n.data as BSTNode;
      const nx = n.x + offsetX;
      const ny = n.y + offsetY;
      const isPulse = d.value === pulseNode;
      const isRoot  = n.parent === null;
      const gFilter = isPulse ? "url(#bst-glow-teal)" : isRoot ? "url(#bst-glow-gold)" : "url(#bst-glow-node)";
      const fill    = isPulse ? C.teal : isRoot ? C.gold : C.node;

      const g = nodeGroup.append("g").attr("transform", `translate(${nx},${ny})`);
      if (isRoot) {
        g.append("circle").attr("r", NODE_R + 5).attr("fill", "none")
          .attr("stroke", C.gold).attr("stroke-width", 1).attr("opacity", 0.4)
          .attr("stroke-dasharray", "4 3");
      }
      g.append("circle").attr("r", NODE_R).attr("fill", fill).attr("filter", gFilter).attr("opacity", isPulse ? 1 : 0.9);
      g.append("circle").attr("r", NODE_R - 5).attr("fill", C.panel).attr("opacity", 0.5);
      g.append("text")
        .attr("text-anchor", "middle").attr("dominant-baseline", "central")
        .attr("fill", isPulse ? C.teal : isRoot ? C.gold : C.textPrimary)
        .attr("font-size", "12px").attr("font-weight", "700")
        .attr("font-family", "JetBrains Mono, monospace").attr("pointer-events", "none")
        .text(d.value);
    });

    if (mode === "live" || bstGameMode === "construct") {
      const slots = computeSlots(tree);
      slotsRef.current = slots;
      const slotGroup = svg.append("g");
      slots.forEach((slot) => {
        const isHovered = hoveredSlot?.parentValue === slot.parentValue && hoveredSlot?.side === slot.side;
        const isError   = errorSlot?.parentValue === slot.parentValue   && errorSlot?.side === slot.side;
        const stroke  = isError ? C.error : isHovered ? C.gold : C.panelBorder;
        const filter  = isHovered ? "url(#bst-glow-gold)" : isError ? "url(#bst-glow-err)" : "none";
        const opacity = isHovered || isError ? 0.9 : 0.35;
        slotGroup.append("circle")
          .attr("cx", slot.x).attr("cy", slot.y).attr("r", NODE_R - 4)
          .attr("fill", "none").attr("stroke", stroke)
          .attr("stroke-width", isHovered || isError ? 2 : 1)
          .attr("stroke-dasharray", isHovered || isError ? "none" : "4 3")
          .attr("opacity", opacity).attr("filter", filter);
        slotGroup.append("text")
          .attr("x", slot.x).attr("y", slot.y)
          .attr("text-anchor", "middle").attr("dominant-baseline", "central")
          .attr("fill", isHovered ? C.gold : C.textMuted)
          .attr("font-size", "10px").attr("font-family", "JetBrains Mono, monospace")
          .attr("pointer-events", "none").attr("opacity", opacity)
          .text(slot.side === "left" ? "L" : "R");
      });
    } else {
      slotsRef.current = [];
    }
  }, [tree, hoveredSlot, errorSlot, pulseNode, mode, bstGameMode]);

  const handleChipDragStart = (e: React.DragEvent<HTMLDivElement>, value: number) => {
    dragValRef.current = value;
    setDragging(value);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(value));
  };

  const handleChipDragEnd = () => {
    setDragging(null);
    dragValRef.current = null;
    setHoveredSlot(null);
  };

  const handleSvgDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const rect   = svgEl.getBoundingClientRect();
    const scaleX = SVG_W / rect.width;
    const scaleY = SVG_H / rect.height;
    const px     = (e.clientX - rect.left) * scaleX;
    const py     = (e.clientY - rect.top)  * scaleY;
    const SNAP   = 40;
    let closest: SlotInfo | null = null;
    let minDist = Infinity;
    for (const slot of slotsRef.current) {
      const dist = Math.hypot(px - slot.x, py - slot.y);
      if (dist < SNAP && dist < minDist) { minDist = dist; closest = slot; }
    }
    setHoveredSlot(closest);
  };

  const handleSvgDragLeave = () => setHoveredSlot(null);

  // ── Drag & Drop with POST /api/bst/validate and POST /api/bst/submit ───────
  const handleSvgDrop = async (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (mode === "live" && matchFinished) {
      setMoveFeedback("This match is over.");
      return;
    }

    const deadline = roundDeadlineRef.current;
    if (mode === "solo" && deadline && (Date.now() >= deadline || roundFinalizedRef.current)) {
      setMoveFeedback("This round has expired.");
      setHoveredSlot(null);
      return;
    }

    const value = dragValRef.current ?? Number(e.dataTransfer.getData("text/plain"));
    const activeSlot = hoveredSlot;
    if (!activeSlot || isNaN(value)) { setHoveredSlot(null); return; }

    if (mode === "live") {
      socket.emit("bst_submit_move", {
        value,
        parentValue: activeSlot.parentValue,
        side: activeSlot.side,
        roomId,
      });
      setHoveredSlot(null);
      setDragging(null);
      dragValRef.current = null;
      return;
    }

    // Solo mode remains unchanged.
    roundAttemptsRef.current += 1;
    const isClientValid = isValidPlacementClient(tree, activeSlot.parentValue, activeSlot.side, value);
    const isApiValid = isClientValid && (await validatePlacementAPI(activeSlot.parentValue, activeSlot.side, value));

    if (isApiValid && deadline && Date.now() < deadline && !roundFinalizedRef.current) {
      const newTree = bstInsert(tree, value);
      setTree(newTree);
      placedRef.current = [...placedRef.current, value];
      setPlaced((p) => [...p, value]);
      const nextQueue = queue.filter((n) => n !== value);
      setQueue(nextQueue);

      const newScore = score + 10;
      setScore(newScore);
      setPulseNode(value);
      setTimeout(() => setPulseNode(null), 800);

      if (nextQueue.length === 0) {
        setWon(true);
        const totalToPlace = numbers.length - 1;
        
        roundFinalizedRef.current = true;
        try {
          const result = await submitScoreAPI(matchId, true, placedRef.current.slice(1), roundAttemptsRef.current);
          onWin?.(result.score);
          onRoundComplete?.({
            correctActions: totalToPlace,
            totalActions:   totalToPlace,
            completed: true,
            matchId: matchId ?? undefined,
            score: result.score,
            accuracy: result.accuracy,
            attempts: roundAttemptsRef.current,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Failed to submit BST score.";
          setLoadError(message);
        }
      }
    } else {
      setErrorSlot(activeSlot);
      setTimeout(() => setErrorSlot(null), 600);
    }
    setHoveredSlot(null);
    setDragging(null);
    dragValRef.current = null;
  };

  const total = numbers.length > 0 ? numbers.length - 1 : 0;
  const liveTimeLeftMs = mode === "live" && matchEndsAt ? Math.max(0, matchEndsAt - clockNow) : 0;
  const liveTimeLeftSeconds = mode === "live"
    ? (matchEndsAt ? Math.max(0, Math.ceil(liveTimeLeftMs / 1000)) : matchCountdownMs ? Math.max(0, Math.ceil(matchCountdownMs / 1000)) : 0)
    : 0;

  if (mode === "solo" && !bstGameMode) {
    const gameModes: Array<{
      id: BSTGameMode;
      title: string;
      description: string;
      Icon: typeof TreePine;
      accent: string;
    }> = [
      {
        id: "construct",
        title: "Construct Tree",
        description: "Place each number in its correct position to build a valid BST.",
        Icon: TreePine,
        accent: "text-gold",
      },
      {
        id: "inorder",
        title: "In-order Traversal",
        description: "Visit the left subtree, root, then right subtree.",
        Icon: GitBranch,
        accent: "text-node",
      },
      {
        id: "preorder",
        title: "Pre-order Traversal",
        description: "Visit the root, left subtree, then right subtree.",
        Icon: ListOrdered,
        accent: "text-teal",
      },
      {
        id: "postorder",
        title: "Post-order Traversal",
        description: "Visit the left subtree, right subtree, then root.",
        Icon: Route,
        accent: "text-error",
      },
    ];

    return (
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="font-sans text-2xl font-bold text-textPrimary">Choose a BST game mode</h2>
          <p className="mt-1 text-sm text-textMuted">Build a tree or practice a traversal order.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {gameModes.map(({ id, title, description, Icon, accent }) => (
            <button
              key={id}
              type="button"
              onClick={() => selectGameMode(id)}
              className="rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-node"
            >
              <Card className="h-full !p-5 transition-colors hover:!border-node">
                <div className="flex h-full flex-col items-start gap-4">
                  <Icon size={24} className={accent} aria-hidden="true" />
                  <div>
                    <h3 className="font-sans text-lg font-semibold text-textPrimary">{title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-textMuted">{description}</p>
                  </div>
                  <span className="mt-auto text-sm font-semibold text-node">Play mode →</span>
                </div>
              </Card>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
        <p className="text-sm text-error">{loadError}</p>
        <Button
          variant="secondary"
          onClick={() => {
            if (bstGameMode && bstGameMode !== "construct") void loadTraversalQuestion(bstGameMode);
            else void loadQuestionFromAPI();
          }}
        >
          Retry Request
        </Button>
      </div>
    );
  }

  if (loading || !tree) {
    return (
      <div className="flex items-center justify-center py-24">
        <motion.div
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ repeat: Infinity, duration: 1.4 }}
          className="font-mono text-sm text-textMuted"
        >
          Fetching new question from API…
        </motion.div>
      </div>
    );
  }

  if (mode === "solo" && bstGameMode && bstGameMode !== "construct") {
    const traversalTitle = bstGameMode === "inorder"
      ? "In-order"
      : bstGameMode === "preorder"
        ? "Pre-order"
        : "Post-order";

    return (
      <div className="flex flex-col gap-5">
        <Card className="!p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TreePine size={16} className="text-teal" aria-hidden="true" />
            <span className="text-sm font-semibold text-textPrimary">{traversalTitle} Traversal</span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-textMuted">
              Round <span className="font-mono font-bold text-textPrimary">{round}/{BST_SESSION_ROUNDS}</span>
            </span>
            <span className="text-textMuted">
              Attempts <span className="font-mono font-bold text-textPrimary">{traversalAttempts}</span>
            </span>
            <span className="text-textMuted">
              Score <span className="font-mono font-bold text-gold">{traversalScore}</span>
            </span>
          </div>
        </Card>

        <Card className="!p-2 overflow-hidden">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="w-full h-auto"
            aria-label="Binary search tree for traversal"
            role="img"
          />
        </Card>

        <Card className="!p-5">
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="font-sans text-lg font-semibold text-textPrimary">
                Find the {traversalTitle} traversal of the given BST.
              </h2>
              <p className="mt-1 text-sm text-textMuted">Enter every node value in order, separated by commas.</p>
            </div>
            <form onSubmit={handleTraversalSubmit} className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                inputMode="text"
                autoComplete="off"
                value={traversalInput}
                onChange={(event) => setTraversalInput(event.target.value)}
                disabled={traversalCorrect || traversalSubmitting}
                placeholder="10, 20, 30, 40, 50"
                aria-label={`${traversalTitle} traversal answer`}
                className="min-w-0 flex-1 rounded-lg border border-panelBorder bg-background px-4 py-3 font-mono text-sm text-textPrimary placeholder:text-textMuted focus:border-node focus:outline-none focus:ring-1 focus:ring-node disabled:opacity-60"
              />
              <Button variant="primary" type="submit" disabled={traversalCorrect || traversalSubmitting}>
                {traversalSubmitting ? "Saving..." : "Submit Answer"}
              </Button>
            </form>

            {traversalSubmitError && (
              <p role="alert" className="text-sm text-error">{traversalSubmitError}</p>
            )}

            {traversalFeedback && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                  traversalFeedback.correct
                    ? "border-teal/40 bg-teal/10 text-teal"
                    : "border-error/40 bg-error/10 text-error"
                }`}
              >
                {traversalFeedback.correct
                  ? <CheckCircle2 size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                  : <XCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />}
                <span>{traversalFeedback.message}</span>
              </div>
            )}

            {traversalFeedback && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                {!traversalFeedback.correct && (
                  <p className="text-xs text-textMuted">You can try again or skip this round.</p>
                )}
                <Button
                  variant="secondary"
                  onClick={() => void advanceTraversalRound()}
                  disabled={traversalSubmitting}
                  className="ml-auto"
                >
                  {traversalSubmitting
                    ? "Saving..."
                    : round >= BST_SESSION_ROUNDS
                      ? "Finish Game"
                      : "Next Round"}
                </Button>
              </div>
            )}
          </div>
        </Card>
      </div>
    );
  }

  if (won && !onRoundComplete) {
    return (
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col items-center gap-6 py-16 text-center"
        >
          <CheckCircle2 size={56} className="text-teal drop-shadow-[0_0_12px_#6EE7C4]" aria-hidden="true" />
          <div>
            <h2 className="font-sans text-2xl font-bold text-textPrimary">Valid BST Built!</h2>
            <p className="mt-1 text-sm text-textMuted">
              You placed all <span className="font-mono text-gold">{total}</span> numbers correctly.
            </p>
            <p className="mt-1 text-sm text-textMuted">
              Final score: <span className="font-mono font-bold text-gold">{score}</span>
            </p>
          </div>
          <Button variant="secondary" onClick={handleReset} className="gap-2">
            <RotateCcw size={14} aria-hidden="true" /> Next Question
          </Button>
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="!p-4 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <TreePine size={16} className="text-teal" aria-hidden="true" />
          <span className="text-sm text-textMuted">Numbers placed:</span>
          <span className="font-mono text-sm font-bold text-textPrimary">
            {placed.length - 1} <span className="text-textMuted font-normal">/ {total}</span>
          </span>
        </div>
        <div className="flex items-center gap-4">
          {mode === "solo" && (
            <div className="flex items-center gap-2" aria-label={`${roundRemainingSeconds} seconds remaining`}>
              <span className="text-sm text-textMuted">Time:</span>
              <span className="font-mono text-lg font-bold text-gold">{formatCountdown(roundRemainingSeconds)}</span>
            </div>
          )}
          <div className="flex items-center gap-2">
            <span className="text-sm text-textMuted">Score:</span>
            <span className="font-mono text-lg font-bold text-gold">{score}</span>
          </div>
          <Button variant="secondary" onClick={handleReset} className="gap-1.5 !px-3 !py-1.5 text-xs shrink-0">
            <RotateCcw size={13} aria-hidden="true" /> Reset
          </Button>
        </div>
      </Card>

      {mode === "live" && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-panelBorder bg-panel px-3 py-2 text-xs text-textMuted">
          <span className="uppercase tracking-[0.16em]">Live BST</span>
          <span className="font-mono text-textPrimary">{liveTimeLeftSeconds}s left</span>
          {moveFeedback && <span className="text-node">{moveFeedback}</span>}
          {opponentProgress && (
            <span>
              Opponent: {opponentProgress.username ?? "Opponent"} · {opponentProgress.correctCount}/{opponentProgress.nextExpectedIndex} · {opponentProgress.accuracy}%
            </span>
          )}
        </div>
      )}

      <div>
        <p className="text-xs uppercase tracking-widest text-textMuted mb-3">
          Drag a number onto a slot
        </p>
        <div className="flex flex-wrap gap-3" role="list" aria-label="Numbers to place">
          {queue.map((value) => (
            <motion.div
              key={value}
              role="listitem"
              draggable
              onDragStart={(e) => handleChipDragStart(e as any, value)}
              onDragEnd={handleChipDragEnd}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.94 }}
              animate={dragging === value ? { opacity: 0.4, scale: 0.92 } : { opacity: 1, scale: 1 }}
              transition={{ type: "spring", stiffness: 380, damping: 22 }}
              className="flex h-12 w-12 cursor-grab active:cursor-grabbing select-none items-center justify-center rounded-full border border-node bg-panel font-mono text-sm font-bold text-node shadow-[0_0_0_2px_#7FA8FF30,0_0_10px_2px_#7FA8FF30] hover:border-gold hover:text-gold hover:shadow-[0_0_0_2px_#FFD36E30,0_0_12px_3px_#FFD36E30] transition-colors duration-200"
              aria-label={`Number chip: ${value}`}
            >
              {value}
            </motion.div>
          ))}
          {queue.length === 0 && !won && (
            <span className="text-sm text-textMuted italic">All numbers placed!</span>
          )}
        </div>
      </div>

      <Card className="!p-2 overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto"
          aria-label="Binary search tree visualisation"
          role="img"
          onDragOver={handleSvgDragOver}
          onDragLeave={handleSvgDragLeave}
          onDrop={handleSvgDrop}
        />
      </Card>

      <div className="flex flex-wrap gap-4 text-xs text-textMuted">
        {[
          { color: "bg-gold", label: "Root node"    },
          { color: "bg-node", label: "Inserted node" },
          { color: "bg-teal", label: "Just placed"   },
        ].map(({ color, label }) => (
          <div key={label} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-full ${color}`} aria-hidden="true" />
            {label}
          </div>
        ))}
        <div className="flex items-center gap-1.5">
          <span className="inline-flex h-3 w-3 items-center justify-center rounded-full border border-dashed border-textMuted text-[7px] font-bold" aria-hidden="true">L</span>
          Drop slot (left / right)
        </div>
      </div>
    </div>
  );
}