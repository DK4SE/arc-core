/**
 * ARC's face: a d20 of black stone and gold, with the eye of a lich in the middle. It is in the welcome window, and in the
 * pictures of tests/eye.html.
 *   watchingDie({ font }) → draw(context, pose), on 900 × 520
 *   wake(canvas)          it opens, and lives until the canvas is gone
 */
import { CENTRE, RESTING, TILT, WAKING, lichEye, poseAt } from "./lich-eye.mjs";

export const WIDTH = 900,
  HEIGHT = 520;
const MIDDLE = [450, 260],
  /** How large the eye is in the die, and how far below its middle. */
  SIZE = 0.53,
  LOW = 14;
const TOP = [0, -248],
  RIGHT_UP = [216, -124],
  RIGHT_DOWN = [216, 124],
  BOTTOM = [0, 248],
  LEFT_DOWN = [-216, 124],
  LEFT_UP = [-216, -124],
  LEFT = [-140, 82],
  RIGHT = [140, 82];
const OUTLINE = [TOP, RIGHT_UP, RIGHT_DOWN, BOTTOM, LEFT_DOWN, LEFT_UP];
/**
 * The faces that can be seen: corners, and how light. The numbers lie as on a real d20: 20 has 2, 8 and 14 beside it, and
 * the eye is where the 8 would be. A number stands on its face: `left` to `right` is its line, `tip` the corner across.
 */
const FACES = [
  [[TOP, LEFT, RIGHT], 0.05],
  [[TOP, LEFT_UP, LEFT], 0.16, { number: 10, left: LEFT_UP, right: TOP, tip: LEFT, size: 54, at: [-134, -110] }],
  [[TOP, RIGHT_UP, RIGHT], -0.2, { number: 16, left: TOP, right: RIGHT_UP, tip: RIGHT, size: 54, at: [134, -110] }],
  [[LEFT_UP, LEFT_DOWN, LEFT], -0.05],
  [[RIGHT_UP, RIGHT_DOWN, RIGHT], -0.45],
  [
    [LEFT, LEFT_DOWN, BOTTOM],
    -0.3,
    { number: 2, left: LEFT_DOWN, right: BOTTOM, tip: LEFT, size: 72, at: [-122, 150] }
  ],
  [
    [RIGHT, RIGHT_DOWN, BOTTOM],
    -0.58,
    { number: 14, left: BOTTOM, right: RIGHT_DOWN, tip: RIGHT, size: 72, at: [122, 150] }
  ],
  [[LEFT, RIGHT, BOTTOM], -0.12, { number: 20, left: LEFT, right: RIGHT, tip: BOTTOM, size: 60, at: [0, 154] }]
];
const EDGES = [
  [TOP, LEFT],
  [TOP, RIGHT],
  [LEFT, RIGHT],
  [LEFT_UP, LEFT],
  [LEFT_DOWN, LEFT],
  [BOTTOM, LEFT],
  [BOTTOM, RIGHT],
  [RIGHT_DOWN, RIGHT],
  [RIGHT_UP, RIGHT]
];

function through(ctx, corners, closed = true) {
  ctx.beginPath();
  for (const corner of corners) ctx.lineTo(...corner);
  if (closed) ctx.closePath();
}
/** Where the stone broke open: from the right corner of the eye once around it. The corners stay below the stone. */
const mix = (a, b, part) => a + (b - a) * part;
const chance = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const BROKEN = (random =>
  Array.from({ length: 26 }, (_, n) => {
    const angle = ((n + (random() - 0.5) * 0.7) / 26) * Math.PI * 2,
      out = 1 + random() * 0.13,
      high = Math.sin(angle) < 0 ? 98 : 84;
    return [
      156 * Math.cos(angle) * out,
      LOW + Math.sign(Math.sin(angle)) * high * Math.abs(Math.sin(angle)) ** 1.15 * out
    ];
  }))(chance(11));
const from = ([x, y], far) => [x * far, LOW + (y - LOW) * far];
/** Cracks run from the break across the faces. */
const CRACKS = (random =>
  [0, 2, 5, 8, 11, 13, 15, 18, 21, 24].map(n => {
    const way = [BROKEN[n]];
    let angle = Math.atan2((BROKEN[n][1] - LOW) * 1.5, BROKEN[n][0]);
    for (let step = 0, steps = 3 + Math.floor(random() * 4); step < steps; step++) {
      angle += (random() - 0.5) * 1.1;
      const [x, y] = way.at(-1);
      way.push([x + Math.cos(angle) * 15, y + Math.sin(angle) * 15]);
    }
    return way;
  }))(chance(23));
function cracks(ctx, ...strokes) {
  for (const way of CRACKS)
    for (const [width, colour] of strokes)
      for (let n = 1; n < way.length; n++) {
        // Thinner, the farther it runs
        Object.assign(ctx, { lineWidth: width * (1 - (n - 1) / way.length), strokeStyle: colour });
        through(ctx, [way[n - 1], way[n]], false);
        ctx.stroke();
      }
}
/** Pieces of the face that hang loose at the break: which one, how many corners of it, how far, how light. */
const PIECES = [
  [3, 3, 1.2, 0.2],
  [8, 2, 1.26, 0.5],
  [12, 2, 1.16, 0.3],
  [15, 3, 1.24, 1],
  [19, 2, 1.2, 0.8],
  [22, 3, 1.18, 0.55]
];
function pieces(ctx) {
  for (const [first, long, far, tone] of PIECES) {
    const edge = Array.from({ length: long + 1 }, (_, n) => BROKEN[(first + n) % BROKEN.length]),
      [a, b] = [edge[0], edge.at(-1)],
      tip = from([mix(a[0], b[0], 0.4), mix(a[1], b[1], 0.4)], far + 0.08);
    ctx.save();
    Object.assign(ctx, { shadowColor: "#000", shadowBlur: 12, shadowOffsetY: 5 });
    ctx.fillStyle = `rgb(${mix(44, 88, tone)},${mix(36, 74, tone)},${mix(39, 78, tone)})`;
    through(ctx, [...edge.map(corner => from(corner, 0.95)), from(b, far - 0.06), tip]);
    ctx.fill();
    ctx.restore();
    Object.assign(ctx, { lineWidth: 1.6, strokeStyle: `rgba(255,238,224,${0.2 + tone * 0.35})` });
    ctx.stroke();
  }
} /** The thickness of the stone, and the dark below it: the eye lies deeper than the face. */
function depth(ctx) {
  ctx.save();
  through(ctx, BROKEN);
  ctx.clip();
  for (const [width, colour, drop] of [
    [64, "rgba(0,0,0,.28)", 10],
    [40, "rgba(0,0,0,.4)", 8],
    [20, "rgba(0,0,0,.75)", 5]
  ]) {
    Object.assign(ctx, { lineWidth: width, strokeStyle: colour });
    ctx.save();
    ctx.translate(0, drop);
    through(ctx, BROKEN);
    ctx.stroke();
    ctx.restore();
  }
  Object.assign(ctx, { lineWidth: 7, strokeStyle: "#54444a" });
  through(ctx, BROKEN);
  ctx.stroke();
  ctx.restore();
}
function layer(paint) {
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT }),
    ctx = canvas.getContext("2d");
  ctx.translate(...MIDDLE);
  ctx.lineJoin = ctx.lineCap = "round";
  paint(ctx);
  return canvas;
}
/** The stone over all but the eye: the light on each face, and the edges between them. */
const shell = () =>
  layer(ctx => {
    for (const [corners, light] of FACES) {
      through(ctx, corners);
      const [low, high] = [0, 1].map(end =>
          corners.reduce((most, [, y]) => Math[end ? "min" : "max"](most, y), end ? 999 : -999)
        ),
        stone = ctx.createLinearGradient(-60, high, 60, low);
      for (const [at, tone] of [
        [0, 1.5],
        [0.45, 0.9],
        [1, 0.45]
      ])
        stone.addColorStop(at, `rgb(${[62, 47, 54].map(v => Math.round(Math.min(255, v * tone * (0.92 + light))))})`);
      ctx.fillStyle = stone;
      ctx.fill();
      // A thin line of gold, set into each face
      const heart = [0, 1].map(n => corners.reduce((sum, corner) => sum + corner[n] / 3, 0));
      through(
        ctx,
        corners.map(corner => corner.map((v, n) => heart[n] + (v - heart[n]) * 0.78))
      );
      Object.assign(ctx, { lineWidth: 1.6, strokeStyle: "rgba(224,185,94,.5)" });
      ctx.stroke();
    }
    for (const [width, colour, up] of [
      [18, "rgba(4,3,3,.9)", 0],
      [9, "#9a7330", 0],
      [3, "#f7dc94", -2.5]
    ]) {
      Object.assign(ctx, { lineWidth: width, strokeStyle: colour });
      for (const [[x, y], [x2, y2]] of EDGES) {
        through(
          ctx,
          [
            [x, y + up],
            [x2, y2 + up]
          ],
          false
        );
        ctx.stroke();
      }
    }
    // The faces swell round the eye
    ctx.fillStyle = ctx.createRadialGradient(0, LOW, 90, 0, LOW, 230);
    for (const [at, colour] of [
      [0, "rgba(0,0,0,.6)"],
      [0.55, "rgba(0,0,0,.3)"],
      [1, "rgba(0,0,0,0)"]
    ])
      ctx.fillStyle.addColorStop(at, colour);
    through(ctx, OUTLINE);
    ctx.fill();
    ctx.save();
    ctx.clip();
    cracks(ctx, [9, "rgba(0,0,0,.85)"]);
    ctx.restore();
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000";
    through(ctx, BROKEN);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    depth(ctx);
    pieces(ctx);
    for (const [width, colour] of [
      [20, "#060607"],
      [12, "#9a7330"],
      [3.5, "#f7dc94"]
    ]) {
      Object.assign(ctx, { lineWidth: width, strokeStyle: colour });
      through(ctx, OUTLINE);
      ctx.stroke();
    }
  });
/** Bends what is drawn next as the face is bent: its line along the edge, its height towards the corner across. */
function ontoFace(ctx, { left, right, tip, at }) {
  const across = [0, 1].map(n => (right[n] - left[n]) / 250),
    middle = [0, 1].map(n => (left[n] + right[n]) / 2),
    below = tip[1] > middle[1] ? 1 : -1,
    high = [0, 1].map(n => (below * (tip[n] - middle[n])) / 217);
  ctx.transform(...across, ...high, ...at);
}
const numbers = (font, colour, glow) =>
  layer(ctx => {
    Object.assign(ctx, {
      textAlign: "center",
      textBaseline: "alphabetic",
      fillStyle: colour,
      shadowColor: glow,
      shadowBlur: 14
    });
    for (const [, , sign] of FACES) {
      if (!sign) continue;
      ctx.save();
      ontoFace(ctx, sign);
      ctx.font = `${sign.size}px ${font}`;
      // In the middle of its own height: no two fonts put their figures at the same place
      const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: low } = ctx.measureText(sign.number);
      ctx.fillText(sign.number, 0, (up - low) / 2);
      ctx.restore();
    }
  }); /** What comes out of the cracks, and falls on the stone and the gold. */
const light = () =>
  layer(ctx => {
    through(ctx, OUTLINE);
    ctx.clip();
    const glow = ctx.createRadialGradient(0, LOW, 80, 0, LOW, 225);
    glow.addColorStop(0, "rgba(255,47,174,.24)");
    glow.addColorStop(1, "rgba(255,47,174,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(-WIDTH, -HEIGHT, WIDTH * 2, HEIGHT * 2);
    Object.assign(ctx, { shadowColor: "#ff2fae", shadowBlur: 12 });
    cracks(ctx, [5, "rgba(255,47,174,.75)"], [2.2, "#ffd0ea"]);
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000";
    through(ctx, BROKEN);
    ctx.fill();
  });
export function watchingDie({ font = '"Modesto Condensed", Georgia, serif' } = {}) {
  const eye = lichEye(),
    over = shell(),
    shine = light(),
    cut = numbers(font, "#e6c574", "#000"),
    alight = numbers(font, "#ffb9e2", "#ff2fae");
  return (ctx, pose = {}) => {
    const { open = 1, pupil = 1 } = pose;
    ctx.save();
    ctx.translate(...MIDDLE);
    through(ctx, OUTLINE);
    ctx.save();
    Object.assign(ctx, { fillStyle: "#0d0a0c", shadowColor: `rgba(255,47,174,${0.5 * open})`, shadowBlur: 34 });
    ctx.fill();
    ctx.restore();
    ctx.clip();
    ctx.translate(0, LOW);
    ctx.rotate(-TILT);
    ctx.scale(SIZE, SIZE);
    ctx.translate(-CENTRE[0], -CENTRE[1]);
    eye(ctx, pose);
    ctx.restore();
    ctx.drawImage(over, 0, 0);
    // Closed, it leaves the cracks dark. When it looks closer, they burn, and the numbers with them.
    const near = Math.min(1, Math.max(0, (1 - pupil) / 0.58));
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, open * (0.5 + 0.5 * near));
    ctx.drawImage(shine, 0, 0);
    ctx.restore();
    ctx.drawImage(cut, 0, 0);
    ctx.save();
    ctx.globalAlpha = near;
    ctx.drawImage(alight, 0, 0);
    ctx.restore();
  };
}

/** `still`: it is awake, and nothing moves. */
export function wake(canvas, { still = false } = {}) {
  Object.assign(canvas, { width: WIDTH, height: HEIGHT });
  const draw = watchingDie(),
    ctx = canvas.getContext("2d");
  let shown = "",
    begun;
  const show = pose => {
    const now = JSON.stringify(pose);
    if (now === shown) return;
    shown = now;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    draw(ctx, pose);
  };
  if (still) return show({});
  const tick = time => {
    if (!canvas.isConnected) return;
    begun ??= time;
    const second = (time - begun) / 1000,
      rest = second - WAKING.seconds;
    show(rest < 0 ? poseAt(WAKING, second) : poseAt(RESTING, rest % RESTING.seconds));
    requestAnimationFrame(tick);
  };
  show(poseAt(WAKING, 0));
  requestAnimationFrame(tick);
}
