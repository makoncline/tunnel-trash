import { mkdirSync, readdirSync, writeFileSync } from "node:fs";

const palettes = {
  apricot: [
    "#172849",
    "#3e517d",
    "#ae797e",
    "#ffbd8e",
    "#ffd59a",
    "#ffecc0",
    "#ffb58d",
    "#8b7999",
    "#4b5b83",
    "#283e63",
    "#152744",
    "#09162b",
  ],
  lilac: [
    "#161f42",
    "#454981",
    "#a1698d",
    "#ffa986",
    "#ffab83",
    "#ffedc5",
    "#ffc599",
    "#917794",
    "#575683",
    "#323662",
    "#192443",
    "#0b142a",
  ],
  arctic: [
    "#0c2842",
    "#295e87",
    "#7c9fb5",
    "#ffbf94",
    "#ffac8a",
    "#fff0ca",
    "#ffb98c",
    "#8a87a6",
    "#456989",
    "#264263",
    "#142c49",
    "#091924",
  ],
  rose: [
    "#252644",
    "#5b4d7b",
    "#b56c82",
    "#ffac86",
    "#ff9278",
    "#ffeab7",
    "#ffc499",
    "#977b96",
    "#59537b",
    "#353960",
    "#1c2646",
    "#0e182e",
  ],
  spruce: [
    "#0d2438",
    "#25536b",
    "#558893",
    "#e9b893",
    "#fdb174",
    "#fff1cd",
    "#ffbc88",
    "#7790a1",
    "#3d6177",
    "#20455e",
    "#102e42",
    "#071a29",
  ],
  indigo: [
    "#131d3f",
    "#343c72",
    "#806392",
    "#e99786",
    "#ff9972",
    "#ffe2b4",
    "#ffb07e",
    "#82739c",
    "#4f5284",
    "#303968",
    "#162244",
    "#0b1129",
  ],
};
let seed,
  sky,
  high,
  haze,
  horizon,
  ember,
  sun,
  light,
  far,
  shade,
  slope,
  fir,
  dark;
const rnd = () =>
  (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
const n = Math.round;
const many = (count, draw) =>
  Array.from({ length: count }, (_, i) => draw(i)).join("");
const path = (color, d, attrs = "") =>
  '<path fill="' + color + '" d="' + d + '" ' + attrs + "/>";
const ink = (color, width, d, attrs = "") =>
  path(
    "none",
    d,
    'stroke="' + color + '" stroke-width="' + width + '" ' + attrs,
  );
const rect = (x, y, w, h, c) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" fill="' +
  c +
  '"/>';
const orb = (x, y, r, c, opacity = 1) =>
  '<circle cx="' +
  x +
  '" cy="' +
  y +
  '" r="' +
  r +
  '" fill="' +
  c +
  '" opacity="' +
  opacity +
  '"/>';
const group = (x, y, scale, d) =>
  '<g transform="translate(' +
  x +
  " " +
  y +
  ") scale(" +
  scale +
  ')">' +
  d +
  "</g>";
const grad = (id, colors) =>
  '<linearGradient id="' +
  id +
  '" x2="0" y2="1">' +
  colors
    .map(([at, c]) => '<stop offset="' + at + '%" stop-color="' + c + '"/>')
    .join("") +
  "</linearGradient>";
function needles(x, y, h, w = 0.28) {
  const a = n(h * 0.14),
    b = n(h * 0.32),
    c = n(h * 0.53),
    d = n(h * 0.7),
    r = Math.max(1, n(h * w));
  return (
    "M" +
    x +
    " " +
    (y - h) +
    "l" +
    -n(0.49 * r) +
    " " +
    b +
    "h" +
    n(0.26 * r) +
    "l" +
    -n(0.51 * r) +
    " " +
    (c - b) +
    "h" +
    n(0.32 * r) +
    "l" +
    -n(0.43 * r) +
    " " +
    (d - c) +
    "h" +
    n(0.39 * r) +
    "L" +
    (x - r) +
    " " +
    (y - a) +
    "l" +
    (r - 1) +
    " -2v" +
    (a + 3) +
    "h2v-" +
    (a + 3) +
    "l" +
    (r - 1) +
    " 2L" +
    (x + n(r * 0.43)) +
    " " +
    (y - h + d) +
    "h" +
    n(r * 0.45) +
    "l" +
    -n(r * 0.49) +
    " " +
    (c - d) +
    "h" +
    n(r * 0.39) +
    "l" +
    -n(r * 0.52) +
    " " +
    (b - c) +
    "h" +
    n(r * 0.25) +
    "Z"
  );
}
const pine = (x, y, h, col = fir, w = 0.25) => path(col, needles(x, y, h, w));
function forest(x, to, contour, min, max, col, step = 5) {
  let d = "M" + x + " 252";
  for (let u = x; u <= to; u += step) {
    const y = n(contour(u)),
      h = n(min + rnd() * (max - min)),
      r = Math.max(2, n(h * 0.22));
    d +=
      "L" +
      (u - r) +
      " " +
      y +
      "l" +
      n(r * 0.6) +
      " -" +
      n(h * 0.4) +
      "h-" +
      n(r * 0.31) +
      "L" +
      u +
      " " +
      (y - h) +
      "l" +
      n(r * 0.68) +
      " " +
      n(h * 0.6) +
      "h-" +
      n(r * 0.32) +
      "L" +
      (u + r) +
      " " +
      y;
  }
  return path(col, d + "V252Z", 'fill-rule="nonzero"');
}
function spruce(x, y, h, bright = true) {
  return group(
    x,
    y,
    Math.round((h * 100) / 100) / 100,
    path(
      dark,
      "M-1 0V-11L-23-7l8-11-8 4 12-13-10 3 11-16-9 4 11-14-7 1 10-16-7 3 9-18-4 1L0-100 8-77l-5 1 11 17-9-5L17-44l-8-4 10 12-9-2 13 19-11-4 12 15-14-4 4 5-12-4V0Z",
    ) +
      (bright
        ? path(
            slope,
            "M0-98-6-79l5-3-8 15 7-6-10 21 8-3-12 16 12-8-12 19 7-3-9 12 11-6 1 4 5-19-6 3 8-21-5 1 4-10z",
          ) +
          path(
            "#8c9ab5",
            "M0-99-6-78l5-5-7 15 6-5 2-5-2 1zm-4 34-10 14 8-6zm1 14-13 12 6-2z",
          )
        : ""),
  );
}
function groves(contours, color = fir) {
  return path(
    color,
    contours
      .map(([x0, y0, x1, y1, width, count]) =>
        many(count, () => {
          const t = rnd(),
            x = n(x0 + t * (x1 - x0) + (rnd() - 0.5) * width),
            y = n(y0 + t * (y1 - y0) + rnd() * 5);
          const h = n(2 + rnd() * Math.max(2, (y - 57) / 18));
          return "M" + x + " " + y + "l-1 1 1-" + h + " 1 " + (h - 1) + "Z";
        }),
      )
      .join(""),
    'opacity=".75"',
  );
}
function chain(y, noise, c, offset = 0) {
  let u = -565,
    d = "M-565 255";
  while (u < 1290) {
    u += n(8 + rnd() * 24);
    d +=
      "L" +
      u +
      " " +
      n(
        y +
          Math.sin(u * 0.031 + offset) * noise +
          Math.sin(u * 0.013) * noise * 0.6 +
          rnd() * 9,
      );
  }
  return path(c, d + "V255Z");
}
function skyLayers(cx, cy, r) {
  const stars = many(130, () => {
    const x = n(rnd() * 1800 - 540),
      y = n(-35 + rnd() * 122);
    return orb(
      x,
      y,
      rnd() < 0.12 ? 1.4 : 0.78,
      "#f6f2ff",
      (0.25 + 0.65 * rnd()).toFixed(2),
    );
  });
  const streaks = many(26, () => {
    const x = n(rnd() * 1120) - 205,
      y = n(71 + rnd() * 83),
      w = n(28 + rnd() * 145);
    return path(
      sun,
      "M" +
        x +
        " " +
        y +
        "l" +
        w +
        " -1 -" +
        n(w * 0.3) +
        " -2 -" +
        n(w * 0.4) +
        " 1Z",
      'opacity=".33"',
    );
  });
  return (
    "<defs>" +
    grad("sky", [
      [0, sky],
      [31, high],
      [48, haze],
      [65, horizon],
      [100, horizon],
    ]) +
    grad("sun", [
      [0, "#fff9d9"],
      [48, sun],
      [100, ember],
    ]) +
    '<radialGradient id="corona"><stop stop-color="' +
    sun +
    '" stop-opacity=".85"/><stop offset=".44" stop-color="' +
    ember +
    '" stop-opacity=".59"/><stop offset="1" stop-color="' +
    ember +
    '" stop-opacity="0"/></radialGradient>' +
    '<pattern id="cut" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><path stroke="' +
    fir +
    '" stroke-width="1" d="M0 0V3" opacity=".5"/></pattern>' +
    "</defs>" +
    rect(-540, -38, 1800, 284, "url(#sky)") +
    '<ellipse cx="' +
    cx +
    '" cy="' +
    cy +
    '" rx="254" ry="95" fill="url(#corona)"/>' +
    stars +
    orb(cx, cy, r + 4, sun, 0.13) +
    orb(cx, cy, r, "url(#sun)") +
    streaks +
    chain(135, 14, far) +
    chain(154, 16, shade, 1) +
    chain(174, 18, slope, 3)
  );
}
function foothills() {
  return forest(
    -545,
    1265,
    (x) => 220 + 16 * Math.cos(x * 0.018) - 17 * Math.sin(0.011 * x),
    12,
    43,
    fir,
    8,
  );
}

function frame() {
  const side = (right) => {
    const start = right ? 652 : -550;
    const end = right ? 1270 : 68;
    return forest(
      start,
      end,
      (x) => {
        const inset = right ? 720 - x : x;
        return 205 + Math.max(-40, inset * 0.66) + Math.sin(x * 0.03) * 8;
      },
      16,
      43,
      dark,
      8,
    );
  };
  return (
    side(false) +
    side(true) +
    spruce(29, 234, 68 + n(rnd() * 31)) +
    spruce(54, 248, 52, false) +
    spruce(701, 238, 75 + n(rnd() * 32)) +
    spruce(676, 240, 46, false) +
    path(dark, "M-545 221H20Q152 238 303 243T698 225H1267V252H-545Z")
  );
}

function render(id, profile) {
  seed = id.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
  [sky, high, haze, horizon, ember, sun, light, far, shade, slope, fir, dark] =
    palettes[profile.palette];
  const origin = profile.headroom ?? 36;
  const background = skyLayers(...profile.sun) + foothills();
  const mountain = profile.draw({
    path,
    ink,
    rect,
    orb,
    group,
    forest,
    pine,
    spruce,
    groves,
    many,
    n,
    rnd,
    sky,
    high,
    haze,
    horizon,
    ember,
    sun,
    light,
    far,
    shade,
    slope,
    fir,
    dark,
  });
  const fade =
    '<defs><linearGradient id="edges"><stop stop-color="black"/><stop offset=".08" stop-color="white"/><stop offset=".92" stop-color="white"/><stop offset="1" stop-color="black"/></linearGradient><mask id="valley" x="-20" y="0" width="760" height="246" maskUnits="userSpaceOnUse"><rect x="-20" width="760" height="246" fill="url(#edges)"/></mask></defs>';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-540 -' +
    origin +
    ' 1800 246" width="1800" height="246">' +
    background +
    fade +
    '<g mask="url(#valley)">' +
    mountain +
    "</g>" +
    frame() +
    "</svg>\n"
  );
}

const proof = process.argv[2] === "--proof";
const profiles = readdirSync(new URL("./peaks/", import.meta.url))
  .filter((file) => file.endsWith(".mjs"))
  .map((file) => file.slice(0, -4));
const ids = proof && process.argv.length > 3 ? process.argv.slice(3) : profiles;
if (proof) mkdirSync("verification/peaks", { recursive: true });
for (const id of ids) {
  if (!profiles.includes(id)) throw new Error("Unknown resort " + id);
  const { profile } = await import("./peaks/" + id + ".mjs");
  const svg = render(id, profile);
  if (proof) {
    const { default: sharp } = await import("sharp");
    const file = "verification/peaks/" + id;
    writeFileSync(file + ".svg", svg);
    await sharp(Buffer.from(svg))
      .extract({ left: 540, top: 0, width: 720, height: 246 })
      .png()
      .toFile(file + ".png");
  } else {
    writeFileSync("public/resort-art/" + id + ".svg", svg);
  }
}
