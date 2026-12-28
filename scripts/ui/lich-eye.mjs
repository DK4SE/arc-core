/**
 * The eye of a lich, drawn line by line on a canvas. watching-die.mjs sets it into a die, which is ARC's face.
 * What does not move (the dead skin, the iris, its ring of signs) is drawn once and kept.
 *   lichEye()             → draw(context, pose), round the point CENTRE, with skin as far as AROUND on each side
 *   poseAt(moves, second) → { open, look, pupil, turn }
 */
export const CENTRE = [453, 258],
  AROUND = 520,
  TILT = -0.165;
const WIDTH = 900,
  HEIGHT = 520;
const MIDDLE = [452, 238],
  IRIS = 172;
/** The corners of the eye, and what bends the edge of each lid when it is wide open. */
const LEFT = [165, 305],
  RIGHT = [742, 208],
  UPPER = [
    [262, 118],
    [560, 62]
  ],
  LOWER = [
    [345, 418],
    [640, 392]
  ];

const mix = (a, b, part) => a + (b - a) * part;
const down = (bend, by) => bend.map(([x, y]) => [x, y + by]);
/** The edge of the upper lid. 0 is wide open, 1 lies on the lower one. */
const lidAt = shut => UPPER.map(([x, y], n) => [mix(x, LOWER[n][0], shut), mix(y, LOWER[n][1], shut)]);
function edge(ctx, [a, b]) {
  ctx.beginPath();
  ctx.moveTo(...LEFT);
  ctx.bezierCurveTo(...a, ...b, ...RIGHT);
}
/** What lies between two lids. */
function between(ctx, upper, [a, b]) {
  edge(ctx, upper);
  ctx.bezierCurveTo(...b, ...a, ...LEFT);
  ctx.closePath();
}
function stroke(ctx, bend, width, colour) {
  ctx.lineWidth = width;
  ctx.strokeStyle = colour;
  edge(ctx, bend);
  ctx.stroke();
}
function gradient(ctx, [x, y, x2, y2], ...stops) {
  const colours = ctx.createLinearGradient(x, y, x2, y2);
  for (const [at, colour] of stops) colours.addColorStop(at, colour);
  return colours;
}
function glowing(ctx, [x, y, from, to], ...stops) {
  const colours = ctx.createRadialGradient(x, y, from, x, y, to);
  for (const [at, colour] of stops) colours.addColorStop(at, colour);
  return colours;
}
/** The same numbers each time: no scale jumps from one frame to the next. */
function chance(seed) {
  let now = seed;
  return () => (now = (now * 16807) % 2147483647) / 2147483647;
}
function sheet(width = WIDTH, height = HEIGHT) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return [canvas, canvas.getContext("2d")];
}

/** A line that no hand drew straight. */
function crack(ctx, x, y, angle, steps, length, random) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let n = 0; n < steps; n++) {
    angle += (random() - 0.5) * 0.9;
    x += Math.cos(angle) * length;
    y += Math.sin(angle) * length;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}
/** Dry skin on bone: folds that follow the lids, crow's feet, and cracks with a light behind them. */
function skin(ctx, random) {
  ctx.fillStyle = glowing(
    ctx,
    [...CENTRE, 150, AROUND],
    [0, "#3b3336"],
    [0.22, "#80747a"],
    [0.5, "#4c3f45"],
    [1, "#171214"]
  );
  ctx.fillRect(CENTRE[0] - AROUND, CENTRE[1] - AROUND, AROUND * 2, AROUND * 2);
  for (const [bend, way] of [
    [UPPER, -1],
    [LOWER, 1]
  ])
    for (let fold = 15; fold >= 1; fold--) {
      const far = way * (18 + fold * 17 + fold ** 2 * 0.9),
        bent = bend.map(([x, y]) => [x + (random() - 0.5) * 34, y + far + (random() - 0.5) * 14]);
      stroke(ctx, bent, 13 - fold * 0.4, "rgba(16,10,22,.5)");
      stroke(ctx, down(bent, 3), 4, "rgba(12,7,17,.85)");
      stroke(ctx, down(bent, 8), 3, `rgba(236,226,210,${0.5 - fold * 0.02})`);
    }
  ctx.lineCap = "round";
  for (let n = 0; n < 900; n++) {
    const angle = random() * Math.PI * 2,
      far = 0.75 + random() * 0.9,
      x = CENTRE[0] + Math.cos(angle) * 330 * far,
      y = CENTRE[1] + Math.sin(angle) * 200 * far;
    ctx.strokeStyle = n % 2 ? "rgba(10,6,14,.3)" : "rgba(222,214,214,.12)";
    ctx.lineWidth = 0.8 + random() * 1.6;
    crack(ctx, x, y, angle + 1.3 + random() * 0.6, 2, 7 + random() * 12, random);
  }
  for (const [[x, y], towards] of [
    [LEFT, Math.PI],
    [RIGHT, 0]
  ])
    for (let n = 0; n < 9; n++) {
      ctx.strokeStyle = "rgba(10,6,14,.75)";
      ctx.lineWidth = 6 - Math.abs(n - 4) * 0.8;
      crack(ctx, x, y, towards + (n - 4) * 0.19, 5, 20, random);
    }
  // The light of what lives in there
  for (let n = 0; n < 13; n++) {
    const angle = (n / 13) * Math.PI * 2 + random() * 0.3,
      from = [CENTRE[0] + Math.cos(angle) * 318, CENTRE[1] + Math.sin(angle) * 176],
      seed = 1 + Math.floor(random() * 1e6);
    for (const [width, colour] of [
      [11, "rgba(8,4,12,.8)"],
      [5, "rgba(214,26,140,.45)"],
      [1.8, "rgba(255,196,232,.9)"]
    ]) {
      Object.assign(ctx, { lineWidth: width, strokeStyle: colour });
      crack(ctx, ...from, angle, 7, 15, chance(seed));
    }
  }
}
const dot = (angle, far) => [Math.cos(angle) * far, Math.sin(angle) * far];
function iris(random) {
  const [canvas, ctx] = sheet(IRIS * 2, IRIS * 2);
  ctx.translate(IRIS, IRIS);
  ctx.fillStyle = glowing(
    ctx,
    [0, 0, 8, IRIS],
    [0, "#fff4fb"],
    [0.18, "#ffb3e0"],
    [0.38, "#ff3fb4"],
    [0.6, "#c0127c"],
    [0.8, "#5c0a42"],
    [0.95, "#1b0414"],
    [1, "#0a0208"]
  );
  ctx.beginPath();
  ctx.arc(0, 0, IRIS, 0, Math.PI * 2);
  ctx.fill();
  for (let n = 0; n < 560; n++) {
    const angle = random() * Math.PI * 2,
      from = 14 + random() * 54,
      to = Math.min(from + 24 + random() * 62, IRIS - 8),
      strength = random();
    ctx.strokeStyle = [
      `rgba(255,226,244,${0.12 + strength * 0.32})`,
      `rgba(60,0,38,${0.2 + strength * 0.4})`,
      `rgba(240,176,70,${0.12 + strength * 0.26})`
    ][n % 3];
    ctx.lineWidth = 0.7 + random() * 2.1;
    ctx.beginPath();
    ctx.moveTo(...dot(angle, from));
    ctx.quadraticCurveTo(...dot(angle + (random() - 0.5) * 0.3, (from + to) / 2), ...dot(angle + 0.12, to));
    ctx.stroke();
  }
  return canvas;
}
/** Signs of no language, on a ring that turns. The same four come back three times, so a third of a turn is a round. */
const SIGNS = [
  "M-7 -11V11M-7 -4L8 -11M-7 5L8 11",
  "M0 -12V12M-9 -5L0 3 9 -5",
  "M-8 -11H8L-8 11H8",
  "M0 -12L9 0 0 12-9 0ZM0 -3V3"
];
function ring() {
  const [canvas, ctx] = sheet(IRIS * 2, IRIS * 2);
  ctx.translate(IRIS, IRIS);
  Object.assign(ctx, {
    strokeStyle: "#ffdcf1",
    shadowColor: "#ff3fb4",
    shadowBlur: 9,
    lineCap: "round",
    lineJoin: "round"
  });
  for (const [far, width] of [
    [98, 2.5],
    [136, 2.5]
  ]) {
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(0, 0, far, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineWidth = 3.4;
  for (let n = 0; n < 12; n++) {
    ctx.save();
    ctx.rotate((n / 12) * Math.PI * 2);
    ctx.translate(0, -117);
    ctx.stroke(new Path2D(SIGNS[n % 4]));
    ctx.restore();
  }
  return canvas;
}
function eyeball(random) {
  const [canvas, ctx] = sheet();
  ctx.fillStyle = glowing(ctx, [450, 240, 90, 310], [0, "#8f7a74"], [0.55, "#574143"], [1, "#100a0c"]);
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const [corner, height, towards] of [
    [172, 300, 0],
    [738, 212, Math.PI]
  ])
    for (let vein = 0; vein < 26; vein++) {
      let x = corner,
        y = height + (random() - 0.5) * 60,
        angle = towards + (random() - 0.5) * 1.3;
      ctx.strokeStyle = `rgba(120,16,48,${0.35 + random() * 0.4})`;
      ctx.lineWidth = 0.8 + random() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let n = 0; n < 7; n++) {
        angle += (random() - 0.5) * 0.7;
        x += Math.cos(angle) * 16;
        y += Math.sin(angle) * 16;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  return canvas;
}
/** A slit that burns at its edges. */
function pupil(ctx, x, wide) {
  const y = MIDDLE[1],
    h = 128;
  Object.assign(ctx, { shadowColor: "#ffdcf1", shadowBlur: 24, fillStyle: "#070205" });
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(TILT);
  ctx.translate(-x, -y);
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.bezierCurveTo(x + wide * 1.2, y - h * 0.35, x + wide * 1.2, y + h * 0.35, x, y + h);
  ctx.bezierCurveTo(x - wide * 1.2, y + h * 0.35, x - wide * 1.2, y - h * 0.35, x, y - h);
  ctx.fill();
  ctx.restore();
  ctx.shadowBlur = 0;
}
function shine(ctx, x, y, wide, high, strength) {
  ctx.fillStyle = `rgba(255,244,250,${strength})`;
  ctx.beginPath();
  ctx.ellipse(x, y, wide, high, -0.42, 0, Math.PI * 2);
  ctx.fill();
}

export function lichEye() {
  const random = chance(7),
    [around, ctx] = sheet(AROUND * 2, AROUND * 2);
  ctx.translate(AROUND - CENTRE[0], AROUND - CENTRE[1]);
  skin(ctx, random);
  const parts = { around, iris: iris(random), ball: eyeball(random), signs: ring() };
  return (target, pose) => drawEye(target, parts, pose);
}
function drawEye(ctx, { around, iris: disc, ball, signs }, { open = 1, look = 0, pupil: wide = 1, turn = 0 } = {}) {
  const rest = lidAt(0),
    upper = lidAt((1 - open) * 0.93);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.drawImage(around, CENTRE[0] - AROUND, CENTRE[1] - AROUND);
  for (const [width, colour] of [
    [44, "rgba(10,5,14,.55)"],
    [30, "#0c0809"],
    [18, "#40312f"]
  ]) {
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    between(ctx, rest, LOWER);
    ctx.stroke();
  }
  if (open > 0.02) inside(ctx, { disc, ball, signs, upper, look, wide, turn });
  if (open < 0.999) lid(ctx, rest, upper);
  stroke(ctx, upper, 11, "#08090a");
  stroke(ctx, down(upper, -5), 2.5, "rgba(224,206,196,.45)");
  stroke(ctx, LOWER, 9, "#0c0909");
  if (open > 0.1) stroke(ctx, down(LOWER, -5), 2.5, `rgba(255,140,210,${0.55 * open})`);
  // What it lights up around itself, and nothing where there is no skin
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = glowing(
    ctx,
    [...MIDDLE, 120, 390],
    [0, `rgba(255,63,180,${0.09 * open})`],
    [1, "rgba(255,63,180,0)"]
  );
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.restore();
}
/** The eye itself. All of it is cut to what the lids leave open: it never shows beside them. */
function inside(ctx, { disc, ball, signs, upper, look, wide, turn }) {
  const [x, y] = MIDDLE;
  ctx.save();
  between(ctx, upper, LOWER);
  ctx.clip();
  ctx.drawImage(ball, 0, 0);
  ctx.drawImage(disc, x + look - IRIS, y - IRIS);
  ctx.save();
  ctx.translate(x + look, y);
  ctx.rotate(turn);
  ctx.globalAlpha = 0.5 + 0.5 * Math.min(1, Math.max(0, (1 - wide) / 0.58));
  ctx.drawImage(signs, -IRIS, -IRIS);
  ctx.restore();
  pupil(ctx, x + look * 1.04, 24 * wide);
  // The shadow of the lids
  for (const [width, dark] of [
    [110, 0.3],
    [74, 0.38],
    [40, 0.5],
    [16, 0.6]
  ])
    stroke(ctx, upper, width, `rgba(0,0,0,${dark})`);
  stroke(ctx, LOWER, 26, "rgba(0,0,0,.42)");
  shine(ctx, 396 + look * 0.35, 178, 25, 11, 0.86);
  shine(ctx, 366 + look * 0.35, 206, 8, 5, 0.42);
  ctx.restore();
}
/** The upper lid on its way down. Its folds go with its edge. */
function lid(ctx, rest, upper) {
  ctx.save();
  between(ctx, rest, upper);
  ctx.clip();
  ctx.fillStyle = "#5f5157";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (let fold = 1; fold < 12; fold++) {
    const bent = down(upper, -fold * 25);
    stroke(ctx, bent, 7, "rgba(14,8,19,.6)");
    stroke(ctx, down(bent, 7), 3, "rgba(236,226,210,.26)");
  }
  ctx.fillStyle = gradient(
    ctx,
    [0, 95, 0, 390],
    [0, "rgba(0,0,0,.72)"],
    [0.45, "rgba(0,0,0,.05)"],
    [1, "rgba(0,0,0,.35)"]
  );
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.restore();
}
/** What it does, as [second, value]. `turns`: how far the ring of signs goes in one round. `look`: left is less than 0. `pupil`: 1 is at ease. */
export const WAKING = {
  seconds: 2.4,
  turns: 0,
  open: [
    [0.3, 0],
    [1.4, 1]
  ],
  look: [[0, 0]],
  pupil: [
    [1.2, 1.9],
    [2.2, 1]
  ]
};
export const RESTING = {
  seconds: 17,
  turns: 2 / 3,
  open: [
    [6, 1],
    [6.1, 0],
    [6.3, 1],
    [15, 1],
    [15.1, 0],
    [15.3, 1]
  ],
  look: [
    [2.4, 0],
    [2.65, -62],
    [3.9, -62],
    [4.2, 66],
    [5.4, 66],
    [5.7, 0]
  ],
  pupil: [
    [9.5, 1],
    [10, 0.42],
    [11.6, 0.42],
    [12.4, 1]
  ]
};
export function poseAt(moves, second) {
  const value = keys => {
    const next = keys.findIndex(([at]) => at > second);
    if (next === 0) return keys[0][1];
    if (next < 0) return keys.at(-1)[1];
    const [[from, a], [to, b]] = [keys[next - 1], keys[next]],
      part = (second - from) / (to - from);
    return mix(a, b, part * part * (3 - 2 * part));
  };
  return {
    open: value(moves.open),
    look: value(moves.look),
    pupil: value(moves.pupil),
    turn: (second / moves.seconds) * moves.turns * Math.PI * 2
  };
}
