import type { ReactNode } from "react";
import type { ServeShape } from "@/lib/foodCatalog";
import { cn } from "@/lib/utils";

// Line art for the "How to serve" sheet. Strokes are currentColor and fills
// are brand tokens, so each drawing follows light and dark themes. Decorative
// only: the SERVE_SHAPE_* caption next to it carries the meaning.
// Food is always the feeding tint, hands are the accent tint and utensils are
// muted, so a parent can tell at a glance which is which. Drawings are literal
// (a fist, a grater, a fork); no dashed "reference" outlines.

const FOOD = "fill-feeding/30";
const FOOD_DARK = "fill-feeding/60";
const HAND = "fill-accent/30";
const UTENSIL = "fill-muted";

function Arrow({ x1, x2, y }: { x1: number; x2: number; y: number }) {
  return <path d={`M${x1} ${y} H${x2} M${x2 - 7} ${y - 6} L${x2} ${y} L${x2 - 7} ${y + 6}`} className="fill-none" />;
}

/**
 * Skin is drawn over an opaque backing so food and utensils behind a hand
 * don't show through the tint.
 */
function Skin({ d }: { d: string }) {
  return (
    <>
      <path d={d} stroke="none" className="fill-background" />
      <path d={d} className={HAND} />
    </>
  );
}

/**
 * A small baby fist seen from the thumb side, closed around something that
 * runs vertically through (0, 0): curled fingers on the right, thumb across
 * the top, forearm leaving the frame to the left. Draw the held item first
 * so the fist covers its middle.
 */
function Fist({ x, y, scale = 1, rotate = 0 }: { x: number; y: number; scale?: number; rotate?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
      <path d="M-12 -8 H-140 V8 H-12 Z" stroke="none" className="fill-background" />
      <path d="M-12 -8 H-140 V8 H-12 Z" stroke="none" className={HAND} />
      <path d="M-12 -8 H-140 M-12 8 H-140" className="fill-none" />
      <Skin d="M-10 -15 H8 A4 3.5 0 0 1 8 -8 A4 3.5 0 0 1 8 -1 A4 3.5 0 0 1 8 6 A4 3.5 0 0 1 8 13 H-6 C-16 13 -19 5 -19 -1 C-19 -9 -16 -15 -10 -15 Z" />
      <path d="M8 -8 H3 M8 -1 H3 M8 6 H3" className="fill-none" strokeWidth={2} />
      <Skin d="M-15 -5 C-11 -13 0 -15 6 -12.5 C10 -11 9.5 -6.5 5.5 -6.5 C-1 -6.5 -7 -4 -11 1 Z" />
    </g>
  );
}

/** A fork, tines up at (0, 0) before `rotate`. */
function Fork({ x, y, rotate = 0, scale = 1 }: { x: number; y: number; rotate?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
      <path d="M-3 6 H3 V44 Q3 48 0 48 Q-3 48 -3 44 Z" className={UTENSIL} />
      <path d="M-8 -14 V-2 Q-8 6 0 7 Q8 6 8 -2 V-14" className={UTENSIL} />
      <path d="M-2.7 -14 V-3 M2.7 -14 V-3" className="fill-none" strokeWidth={2} />
    </g>
  );
}

/** A spoon with its bowl at (0, 0) and the handle running off at `angle` degrees. */
function Spoon({ x, y, angle, length = 50 }: { x: number; y: number; angle: number; length?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <path d={`M10 -3.5 H${length} Q${length + 4} 0 ${length} 3.5 H10 Z`} className={UTENSIL} />
      <ellipse cx="0" cy="0" rx="13" ry="8" className={UTENSIL} />
    </g>
  );
}

/** One irregular crumb: six points around (x, y), jittered by `seed`. */
function crumb(x: number, y: number, r: number, seed: number): string {
  const jitter = [1, 0.7, 0.95, 0.6, 0.9, 0.75, 1, 0.65];
  const pts = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 + seed;
    const k = r * jitter[(i + seed * 3) % jitter.length];
    return `${(x + Math.cos(a) * k).toFixed(1)} ${(y + Math.sin(a) * k * 0.8).toFixed(1)}`;
  });
  return `M${pts.join(" L")} Z`;
}

/** A rounded finger shape from tip (x1, y1) to base (x2, y2), `r` wide each side. */
function capsule(x1: number, y1: number, x2: number, y2: number, r: number): string {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const nx = -Math.sin(a) * r;
  const ny = Math.cos(a) * r;
  const f = (n: number) => n.toFixed(1);
  return `M${f(x1 + nx)} ${f(y1 + ny)} L${f(x2 + nx)} ${f(y2 + ny)} L${f(x2 - nx)} ${f(y2 - ny)} L${f(x1 - nx)} ${f(y1 - ny)} A${r} ${r} 0 0 0 ${f(x1 + nx)} ${f(y1 + ny)} Z`;
}

/** A bowl with its rim at `top`, spanning x1..x2. */
function Bowl({ x1, x2, top, depth }: { x1: number; x2: number; top: number; depth: number }) {
  const w = x2 - x1;
  return (
    <path
      d={`M${x1} ${top} H${x2} C${x2 - w * 0.04} ${top + depth * 0.7} ${x2 - w * 0.28} ${top + depth} ${x1 + w / 2} ${top + depth} C${x1 + w * 0.28} ${top + depth} ${x1 + w * 0.04} ${top + depth * 0.7} ${x1} ${top} Z`}
      className={UTENSIL}
    />
  );
}

// One lengthwise grape quarter seen from the side: a flat cut face (the
// straight edge) and a curved skin side, pointed at both ends.
const WEDGE = "M-4.5 -27 C7.5 -14 7.5 14 -4.5 27 Z";

const SHAPES: Record<ServeShape, ReactNode> = {
  // Two soft strips lying ready, and one held upright in a baby's fist with
  // its top end poking out to chew on.
  spear: (
    <>
      <rect x="94" y="30" width="58" height="13" rx="6.5" className={FOOD} />
      <rect x="94" y="56" width="58" height="13" rx="6.5" className={FOOD} />
      <rect x="54" y="8" width="13" height="84" rx="6.5" className={FOOD} />
      <Fist x={60} y={56} />
    </>
  ),
  // A bowl with a soft mound of mash and a spoon resting in it.
  mash: (
    <>
      <Bowl x1={22} x2={138} top={52} depth={42} />
      <path d="M32 52 C38 36 58 30 80 30 C102 30 120 36 128 52 Z" className={FOOD} />
      <path d="M62 42 C70 36 86 36 94 42" className="fill-none" strokeWidth={2} />
      <Spoon x={108} y={40} angle={-38} length={52} />
    </>
  ),
  // A spoon with a mound of food on it, a baby's fist closing on the handle.
  "pre-loaded-spoon": (
    <>
      <Spoon x={124} y={38} angle={160} length={104} />
      <path d="M110 37 C112 28 119 25 125 25 C132 25 138 29 139 36 Z" className={FOOD} />
      <Fist x={64} y={60} rotate={-110} />
    </>
  ),
  // A mound of soft food with fine flecks stirred through, beside a small
  // heap of tiny chopped bits on a board.
  "finely-chopped": (
    <>
      <Bowl x1={8} x2={84} top={56} depth={32} />
      <path d="M16 56 C22 40 36 36 46 36 C58 36 72 42 76 56 Z" className={FOOD} />
      {[[30, 49], [40, 44], [52, 46], [62, 51], [36, 53], [48, 52], [58, 41]].map(([x, y], i) => (
        <rect key={`f${x}`} x={x} y={y} width="3.5" height="3" rx="0.8" transform={`rotate(${i * 25} ${x} ${y})`} stroke="none" className="fill-feeding" />
      ))}
      <rect x="96" y="76" width="58" height="12" rx="4" className={UTENSIL} />
      {[
        [108, 70], [115, 66], [122, 62], [129, 66], [136, 70], [143, 72], [112, 73], [119, 72], [126, 70], [133, 73], [140, 74], [125, 56], [120, 59], [131, 60],
      ].map(([x, y], i) => (
        <rect key={`c${x}-${y}`} x={x} y={y} width="5" height="5" rx="1" transform={`rotate(${(i * 37) % 90} ${x + 2.5} ${y + 2.5})`} strokeWidth={1.5} className={FOOD_DARK} />
      ))}
    </>
  ),
  // Loose, irregular soft crumbles scattered on a plate.
  crumbles: (
    <>
      <ellipse cx="80" cy="66" rx="70" ry="24" className={UTENSIL} />
      <ellipse cx="80" cy="66" rx="52" ry="15" className="fill-none opacity-40" strokeWidth={2} />
      {[
        [52, 58, 7, 1], [66, 66, 6, 2], [80, 56, 8, 3], [94, 66, 7, 4], [108, 58, 6, 5], [72, 76, 5, 6], [90, 77, 6, 7],
        [58, 72, 5, 8], [104, 74, 5, 9], [118, 66, 5, 10], [42, 66, 5, 11], [84, 66, 4, 12],
      ].map(([x, y, r, s]) => (
        <path key={`${x}-${y}`} d={crumb(x, y, r, s)} strokeWidth={2} className={FOOD_DARK} />
      ))}
    </>
  ),
  // A soft pile of thin strands, with a fork pulling a few of them apart.
  shreds: (
    <>
      <ellipse cx="72" cy="74" rx="64" ry="18" className={UTENSIL} />
      {[
        "M24 74 C36 60 48 72 60 62 C70 54 80 64 92 58",
        "M28 80 C40 70 52 80 64 70 C74 62 86 72 100 64",
        "M34 66 C44 54 56 62 66 54 C76 48 86 56 96 50",
        "M40 84 C52 76 62 84 74 78 C84 72 94 78 106 72",
        "M92 58 C104 52 112 50 124 44",
        "M100 64 C110 58 118 54 128 46",
        "M96 50 C106 44 114 42 122 40",
      ].map((d) => (
        <g key={d}>
          <path d={d} className="fill-none" strokeWidth={6} />
          <path d={d} className="fill-none stroke-feeding/60" strokeWidth={2.5} />
        </g>
      ))}
      <Fork x={120} y={50} rotate={-127} scale={0.9} />
    </>
  ),
  // A fish fillet breaking along its layers into small flakes, a fork beside
  // it, and the fishbone lifted out above.
  flakes: (
    <>
      <path d="M8 62 C8 50 16 46 28 46 H76 C82 46 84 52 80 56 C86 60 84 68 78 70 C82 76 78 80 72 80 H28 C16 80 8 74 8 62 Z" className={FOOD} />
      <path d="M28 48 Q20 63 28 78 M44 47 Q36 63 44 79 M60 47 Q52 63 60 79" className="fill-none" strokeWidth={2} />
      {[
        [96, 54, -12], [108, 74, 10], [118, 50, 18],
      ].map(([x, y, r]) => (
        <path key={x} d="M0 -9 Q-6 0 0 9 H8 Q2 0 8 -9 Z" transform={`translate(${x} ${y}) rotate(${r})`} className={FOOD} />
      ))}
      <g strokeWidth={2}>
        <path d="M26 24 H74 M74 24 L82 17 M74 24 L82 31" className="fill-none" />
        <path d="M36 15 Q40 24 36 33 M46 15 Q50 24 46 33 M56 15 Q60 24 56 33 M66 17 Q69 24 66 31" className="fill-none" />
        <circle cx="24" cy="24" r="3" className="fill-none" />
      </g>
      <Fork x={146} y={34} rotate={6} scale={0.85} />
    </>
  ),
  // A little heap of fine powder, and a spoonful of it tipping into a bowl of
  // porridge.
  powder: (
    <>
      <path d="M10 86 C14 70 26 62 36 62 C46 62 58 70 62 86 Z" className="fill-accent/15" />
      {[
        [24, 80], [30, 74], [36, 68], [42, 74], [48, 80], [36, 80], [30, 84], [42, 84], [54, 84], [18, 84], [36, 74], [44, 70], [28, 78],
      ].map(([x, y]) => (
        <circle key={`p${x}-${y}`} cx={x} cy={y} r={1.2} stroke="none" className="fill-foreground" />
      ))}
      <Bowl x1={78} x2={154} top={58} depth={34} />
      <path d="M86 58 C92 50 104 48 116 48 C128 48 140 50 146 58 Z" className={FOOD} />
      <Spoon x={100} y={26} angle={200} length={44} />
      {[[106, 36], [110, 42], [104, 44], [112, 48], [108, 50]].map(([x, y]) => (
        <circle key={`d${x}-${y}`} cx={x} cy={y} r={1.2} stroke="none" className="fill-foreground" />
      ))}
      {[[96, 24], [100, 22], [104, 25], [98, 28], [102, 28]].map(([x, y]) => (
        <circle key={`s${x}-${y}`} cx={x} cy={y} r={1.1} stroke="none" className="fill-foreground" />
      ))}
    </>
  ),
  // A neutral soft strip (not bread: thin-spread is drawn for nut and seed
  // butters, so the base must not imply wheat) with a thin, even layer on top
  // and the butter knife that spread it.
  "thin-spread": (
    <>
      <rect x="14" y="58" width="112" height="24" rx="8" className={UTENSIL} />
      <path d="M18 58 C40 53 70 55 96 53 C108 52 116 54 122 58 L122 63 C100 61 70 62 46 63 C34 63 24 63 18 63 Z" strokeWidth={2} className={FOOD_DARK} />
      <path d="M92 48 L132 26 C136 24 139 29 135 32 L96 54 Z" className={UTENSIL} />
      <path d="M135 29 L154 18" className="fill-none" strokeWidth={6} />
    </>
  ),
  // A box grater with a fluffy pile of fine shreds beside it.
  grated: (
    <>
      <path d="M44 22 C44 8 70 8 70 22" className="fill-none" strokeWidth={3} />
      <path d="M26 90 L38 22 H76 L88 90 Z" className={UTENSIL} />
      {[34, 46, 58, 70, 82].flatMap((y, row) =>
        [0, 1, 2, 3].map((i) => {
          const x = 40 + row * -1.6 + i * (10 + row * 0.8);
          return <path key={`${row}-${i}`} d={`M${x} ${y} q3 -3 6 0`} className="fill-none" strokeWidth={1.8} />;
        }),
      )}
      <path
        d="M98 90 C96 80 102 72 108 72 C108 64 116 58 122 62 C126 54 136 56 138 64 C146 62 152 70 148 78 C154 82 154 90 150 90 Z"
        className={FOOD}
      />
      <path d="M106 84 q4 -5 8 0 M116 78 q4 -5 8 0 M126 72 q4 -5 8 0 M126 84 q4 -5 8 0 M136 80 q4 -5 8 0 M118 68 q4 -4 7 0" className="fill-none" strokeWidth={1.8} />
    </>
  ),
  // A round berry, then the same berry pressed flat under a fingertip.
  flattened: (
    <>
      <circle cx="30" cy="64" r="16" className={FOOD} />
      <path d="M25 50 L30 54 L35 50 M30 48 V54" className="fill-none" strokeWidth={2} />
      <Arrow x1={56} x2={82} y={64} />
      <ellipse cx="124" cy="82" rx="30" ry="8" className={FOOD} />
      <path d="M111 -4 V63 A13 13 0 0 0 137 63 V-4 Z" stroke="none" className="fill-background" />
      <path d="M111 -4 V63 A13 13 0 0 0 137 63 V-4 Z" stroke="none" className={HAND} />
      <path d="M111 -4 V63 A13 13 0 0 0 137 63 V-4" className="fill-none" />
      <path d="M117 50 H131 V58 A7 7 0 0 1 117 58 Z" strokeWidth={2} className="fill-background/60" />
      <path d="M115 28 q9 4 18 0" className="fill-none" strokeWidth={2} />
    </>
  ),
  // One whole grape with its lengthwise cut marked, then that grape cut into
  // four long wedges, spaced apart so the group can't read as round.
  quartered: (
    <>
      <ellipse cx="26" cy="52" rx="13" ry="24" className={FOOD} />
      <path d="M26 28 q2 -7 6 -9" className="fill-none" />
      <path d="M26 31 V73" className="fill-none" strokeWidth={1.8} strokeDasharray="3 3" />
      <Arrow x1={47} x2={71} y={52} />
      {[
        [92, -10], [111, -4], [130, 4], [149, 10],
      ].map(([cx, angle]) => (
        <path key={cx} d={WEDGE} transform={`translate(${cx} 52) rotate(${angle})`} className={FOOD} />
      ))}
    </>
  ),
  // Small soft cubes, one picked up between a thumb and finger.
  "bite-size": (
    <>
      {[
        [14, 30], [38, 22], [26, 54], [52, 46], [66, 70], [16, 78], [42, 78],
      ].map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="13" height="13" rx="4" className={FOOD} />
      ))}
      <rect x="102" y="45" width="13" height="13" rx="4" className={FOOD} />
      <Skin d={capsule(116, 38, 152, 28, 7)} />
      <Skin d={capsule(116, 65, 150, 74, 8)} />
      <Skin d="M140 40 C140 26 150 20 158 20 H172 V86 H158 C148 86 140 76 140 64 Z" />
    </>
  ),
  // A baby's fist wrapped around one big soft piece, the piece sticking out
  // above and below the hand.
  "palm-chunk": (
    <>
      <path
        transform="translate(-24 0)"
        d="M90 18 C88 8 100 4 108 8 C118 4 128 10 126 20 C132 30 128 40 124 46 L124 64 C130 72 130 84 122 90 C114 96 100 96 92 90 C84 84 84 72 90 64 L90 46 C84 38 84 26 90 18 Z"
        className={FOOD}
      />
      <path d="M76 18 q6 4 12 0 M74 84 q8 -4 16 0" className="fill-none" strokeWidth={2} />
      <Fist x={86} y={54} scale={1.3} />
    </>
  ),
};

export function ServeShapeIllustration({ shape, className }: { shape: ServeShape; className?: string }) {
  return (
    <svg
      viewBox="0 0 160 100"
      aria-hidden="true"
      focusable="false"
      data-shape={shape}
      className={cn("h-24 w-auto text-foreground/80", className)}
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SHAPES[shape]}
    </svg>
  );
}
