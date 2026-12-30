// The pictures a film template holds until the person puts theirs (plan S1.2): flat drawings made here, as
// SVG, of what the slot is for (a house, a room, a dish, a figure from behind, a phone's screen…). No photograph,
// no face, no brand: shapes and colours only, so nothing in a template has doubtful rights, and a slot says at
// a glance what goes in it. Drawn at 2400 × 1600 (a picture shown full frame stays sharp).

export type PictureKind = 'house' | 'room' | 'garden' | 'dish' | 'table' | 'figure' | 'outfit' | 'work1' | 'work2' | 'work3' | 'work4' | 'phone' | 'before' | 'after' | 'stage'
  | 'cake' | 'flowers' | 'beach' | 'mountain' | 'map';

export const PICTURE_W = 2400, PICTURE_H = 1600;

const svg = (body: string, ground: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${PICTURE_W}" height="${PICTURE_H}" viewBox="0 0 1200 800"><rect width="1200" height="800" fill="${ground}"/>${body}</svg>`;
const sky = (id: string, a: string, b: string) => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>`;

const DRAWINGS: Record<PictureKind, () => string> = {
  // a house in its garden under a clear sky
  house: () => svg(`${sky('s', '#9cc7e8', '#e8f1f7')}<rect width="1200" height="560" fill="url(#s)"/><circle cx="960" cy="150" r="70" fill="#ffd27a"/>
    <rect y="540" width="1200" height="260" fill="#8fb36b"/><path d="M0 600 Q300 560 600 600 T1200 590 V800 H0Z" fill="#7aa05a"/>
    <rect x="380" y="330" width="440" height="270" fill="#efe6d8"/><path d="M350 340 L600 180 L850 340Z" fill="#b5563c"/>
    <rect x="560" y="450" width="80" height="150" fill="#6b4a3a"/><rect x="420" y="390" width="100" height="80" fill="#9fc9e6" stroke="#fff" stroke-width="8"/>
    <rect x="680" y="390" width="100" height="80" fill="#9fc9e6" stroke="#fff" stroke-width="8"/><rect x="560" y="600" width="80" height="200" fill="#d9cdb8"/>
    <circle cx="200" cy="470" r="90" fill="#5f8c45"/><rect x="190" y="520" width="20" height="90" fill="#6b4a3a"/>`, '#e8f1f7'),
  // a living room: a window of light, a sofa, a lamp, a plant
  room: () => svg(`<rect width="1200" height="560" fill="#ece4d6"/><rect y="560" width="1200" height="240" fill="#c9a77f"/>
    <rect x="700" y="110" width="320" height="330" fill="#cfe6f5" stroke="#fff" stroke-width="14"/><path d="M860 110 V440 M700 275 H1020" stroke="#fff" stroke-width="10"/>
    <rect x="160" y="420" width="460" height="150" rx="30" fill="#5d7a8c"/><rect x="140" y="390" width="80" height="190" rx="30" fill="#4e6878"/><rect x="560" y="390" width="80" height="190" rx="30" fill="#4e6878"/>
    <rect x="210" y="360" width="140" height="90" rx="20" fill="#d98e5a"/><rect x="100" y="230" width="8" height="350" fill="#3d3d3d"/><path d="M60 230 H150 L130 170 H80Z" fill="#f2d49b"/>
    <rect x="1050" y="500" width="70" height="80" fill="#a86a48"/><circle cx="1085" cy="450" r="60" fill="#5f8c45"/><circle cx="1050" cy="410" r="40" fill="#6f9c55"/>`, '#ece4d6'),
  // a garden: hills, trees, a path
  garden: () => svg(`${sky('s', '#b8dcef', '#f3f8fb')}<rect width="1200" height="500" fill="url(#s)"/><path d="M0 420 Q300 330 600 400 T1200 380 V800 H0Z" fill="#9cc27a"/>
    <path d="M0 520 Q400 460 800 520 T1200 510 V800 H0Z" fill="#82ad62"/><path d="M520 800 Q600 620 700 520 L740 520 Q660 640 680 800Z" fill="#e6d9bd"/>
    ${[[180, 420, 80], [320, 450, 60], [900, 410, 90], [1060, 450, 70]].map(([x, y, r]) => `<rect x="${x - 10}" y="${y}" width="20" height="${r}" fill="#6b4a3a"/><circle cx="${x}" cy="${y - r / 2}" r="${r}" fill="#5f8c45"/>`).join('')}`, '#f3f8fb'),
  // a dish seen from above on a table
  dish: () => svg(`<rect width="1200" height="800" fill="#7b4e36"/><path d="M0 0 H1200 V800 H0Z" fill="none"/><circle cx="600" cy="400" r="300" fill="#f7f3ec"/><circle cx="600" cy="400" r="230" fill="#efe9df"/>
    <circle cx="540" cy="360" r="90" fill="#e2a33c"/><circle cx="660" cy="350" r="70" fill="#c8452f"/><circle cx="620" cy="470" r="80" fill="#6c9a3f"/><circle cx="520" cy="470" r="40" fill="#f2d49b"/>
    <rect x="200" y="140" width="22" height="520" rx="10" fill="#c9c9c9"/><rect x="980" y="140" width="22" height="520" rx="10" fill="#c9c9c9"/><path d="M970 140 h42 v120 q-21 20 -42 0z" fill="#c9c9c9"/>`, '#7b4e36'),
  // a table laid in a warm room: glasses and a candle
  table: () => svg(`<rect width="1200" height="800" fill="#3a2a24"/><circle cx="600" cy="220" r="260" fill="#5a3b2c" opacity="0.6"/><rect y="520" width="1200" height="280" fill="#f2ebe0"/>
    <rect x="560" y="370" width="40" height="160" fill="#f7f0e1"/><path d="M580 330 q14 22 0 40 q-14 -18 0 -40z" fill="#ffcc66"/>
    ${[300, 820].map((x) => `<path d="M${x} 360 h80 q0 90 -40 100 q-40 -10 -40 -100z" fill="#cfe6f5" opacity="0.85"/><rect x="${x + 36}" y="460" width="8" height="60" fill="#cfe6f5"/>`).join('')}
    <ellipse cx="600" cy="640" rx="260" ry="60" fill="#e6ddcf"/>`, '#3a2a24'),
  // a figure from behind, no face: head, shoulders, a coat
  figure: () => svg(`<rect width="1200" height="800" fill="#d9c4b4"/><circle cx="600" cy="250" r="110" fill="#4a3b33"/><path d="M380 800 Q380 420 600 400 Q820 420 820 800Z" fill="#2f3f52"/>
    <path d="M560 400 L600 520 L640 400Z" fill="#e8ddd2"/>`, '#d9c4b4'),
  // a garment on its hanger
  outfit: () => svg(`<rect width="1200" height="800" fill="#efe6e1"/><path d="M600 90 q30 0 30 30 q0 26 -30 34 v30" fill="none" stroke="#8c8c8c" stroke-width="8"/>
    <path d="M440 260 L600 190 L760 260Z" fill="none" stroke="#8c8c8c" stroke-width="8"/><path d="M470 250 L540 220 Q600 260 660 220 L730 250 L700 400 L780 720 H420 L500 400Z" fill="#c98a8a"/>
    <path d="M500 400 H700" stroke="#a86b6b" stroke-width="10"/>`, '#efe6e1'),
  // four pieces of work: geometric compositions in four palettes
  work1: () => svg(`<circle cx="430" cy="400" r="240" fill="#ff6b4a"/><rect x="560" y="200" width="360" height="400" fill="#1f3a5f"/><circle cx="740" cy="400" r="90" fill="#ffd27a"/>`, '#f4efe6'),
  work2: () => svg(`<path d="M0 800 L600 120 L1200 800Z" fill="#2ec4b6"/><path d="M300 800 L700 340 L1100 800Z" fill="#14213d"/><circle cx="900" cy="200" r="80" fill="#ff9f1c"/>`, '#fdf6ec'),
  work3: () => svg(`${[0, 1, 2, 3, 4].map((i) => `<rect x="${140 + i * 190}" y="${160 + (i % 2) * 120}" width="150" height="${360 - (i % 2) * 120}" fill="${['#5b8cff', '#ff4f79', '#ffc857', '#2ec4b6', '#14213d'][i]}"/>`).join('')}`, '#f7f7f2'),
  work4: () => svg(`<circle cx="600" cy="400" r="300" fill="none" stroke="#ff4f79" stroke-width="60"/><circle cx="600" cy="400" r="170" fill="#5b8cff"/><rect x="560" y="60" width="80" height="680" fill="#ffc857" opacity="0.9"/>`, '#161b22'),
  // a phone with an app's screen: blocks for a title, a picture, rows
  phone: () => svg(`<circle cx="600" cy="400" r="330" fill="#5b8cff" opacity="0.18"/><rect x="450" y="60" width="300" height="680" rx="44" fill="#14161c"/><rect x="468" y="90" width="264" height="620" rx="30" fill="#f4f6fb"/>
    <rect x="492" y="130" width="150" height="22" rx="11" fill="#14213d"/><rect x="492" y="180" width="216" height="180" rx="18" fill="#5b8cff"/>
    ${[0, 1, 2].map((i) => `<circle cx="514" cy="${412 + i * 80}" r="22" fill="${['#ff4f79', '#2ec4b6', '#ffc857'][i]}"/><rect x="550" y="${398 + i * 80}" width="150" height="14" rx="7" fill="#c3c9d6"/><rect x="550" y="${420 + i * 80}" width="100" height="12" rx="6" fill="#dde1ea"/>`).join('')}`, '#e9eef8'),
  // the same corner before and after: bare and grey, then fresh and lit
  before: () => svg(`<rect width="1200" height="560" fill="#b9b4ad"/><rect y="560" width="1200" height="240" fill="#8d877f"/><rect x="720" y="130" width="300" height="300" fill="#a9b3ba" stroke="#9a948c" stroke-width="14"/>
    <rect x="200" y="440" width="380" height="130" fill="#7d776f"/><path d="M120 120 L260 180 M900 520 L1000 600" stroke="#6f6a63" stroke-width="6"/>`, '#b9b4ad'),
  after: () => svg(`<rect width="1200" height="560" fill="#f1e9dc"/><rect y="560" width="1200" height="240" fill="#c9a77f"/><rect x="720" y="130" width="300" height="300" fill="#cfe6f5" stroke="#fff" stroke-width="14"/>
    <rect x="200" y="440" width="380" height="130" rx="26" fill="#5d7a8c"/><rect x="230" y="400" width="120" height="70" rx="16" fill="#d98e5a"/><circle cx="1080" cy="480" r="60" fill="#5f8c45"/><rect x="1050" y="520" width="60" height="60" fill="#a86a48"/>`, '#f1e9dc'),
  // a stage under lights, a crowd in silhouette
  stage: () => svg(`<rect width="1200" height="800" fill="#1a1230"/>${[300, 600, 900].map((x, i) => `<path d="M${x} 0 L${x - 180} 600 H${x + 180}Z" fill="${['#ff4f79', '#7b5cff', '#2ec4b6'][i]}" opacity="0.28"/>`).join('')}
    <rect y="560" width="1200" height="60" fill="#2b2147"/>${Array.from({ length: 14 }, (_, i) => `<circle cx="${40 + i * 86}" cy="${690 + (i % 3) * 14}" r="${34 + (i % 2) * 8}" fill="#0d0a18"/>`).join('')}<rect y="700" width="1200" height="100" fill="#0d0a18"/>`, '#1a1230'),
  // a cake with its candles on a table
  cake: () => svg(`<rect width="1200" height="800" fill="#fde7d9"/><rect y="560" width="1200" height="240" fill="#f3c6a8"/><ellipse cx="600" cy="600" rx="330" ry="50" fill="#ffffff"/>
    <rect x="380" y="400" width="440" height="190" rx="24" fill="#f78fa7"/><rect x="380" y="400" width="440" height="50" rx="24" fill="#fff4f0"/><rect x="430" y="300" width="340" height="110" rx="20" fill="#ffd27a"/>
    ${[480, 560, 640, 720].map((x) => `<rect x="${x - 8}" y="230" width="16" height="74" rx="6" fill="#5b8cff"/><path d="M${x} 196 q16 22 0 36 q-16 -14 0 -36z" fill="#ffb238"/>`).join('')}`, '#fde7d9'),
  // a bunch of flowers in a vase
  flowers: () => svg(`<rect width="1200" height="800" fill="#f6efe6"/><path d="M520 520 h160 l-20 260 h-120z" fill="#cfe0e8"/>
    ${[[600, 300, '#f2a7b5'], [500, 350, '#ffffff'], [700, 340, '#f6d27a'], [560, 230, '#ffffff'], [660, 250, '#f2a7b5'], [450, 260, '#e9c4d8'], [750, 270, '#ffffff']].map(([x, y, c]) => `<path d="M600 540 Q${(Number(x) + 600) / 2} ${Number(y) + 120} ${x} ${y}" stroke="#6f9c55" stroke-width="8" fill="none"/>${[0, 72, 144, 216, 288].map((a) => `<circle cx="${Number(x) + 30 * Math.cos((a * Math.PI) / 180)}" cy="${Number(y) + 30 * Math.sin((a * Math.PI) / 180)}" r="26" fill="${c}"/>`).join('')}<circle cx="${x}" cy="${y}" r="16" fill="#e2a33c"/>`).join('')}`, '#f6efe6'),
  // a beach: sea, sand, a parasol
  beach: () => svg(`${sky('s', '#8fd0f0', '#e9f7fd')}<rect width="1200" height="420" fill="url(#s)"/><circle cx="220" cy="140" r="70" fill="#ffd27a"/><rect y="400" width="1200" height="160" fill="#2e9cca"/>
    <path d="M0 520 Q300 490 600 520 T1200 510 V800 H0Z" fill="#f2dfb3"/><rect x="796" y="420" width="10" height="220" fill="#6b4a3a"/><path d="M640 440 Q800 300 960 440Z" fill="#ff6b4a"/><path d="M640 440 Q720 360 800 440 Q880 360 960 440" fill="#ffffff" opacity="0.6"/>`, '#e9f7fd'),
  // mountains under the morning sky, a lake
  mountain: () => svg(`${sky('s', '#f6c9a4', '#fbe9da')}<rect width="1200" height="800" fill="url(#s)"/><path d="M0 600 L260 260 L420 440 L620 180 L860 480 L1000 340 L1200 560 V800 H0Z" fill="#6c7fa1"/>
    <path d="M620 180 L700 280 L660 270 L620 300 L580 270 L540 280Z" fill="#ffffff"/><path d="M0 640 L300 420 L520 620 L760 440 L1200 660 V800 H0Z" fill="#4e6181"/><rect y="660" width="1200" height="140" fill="#8fb8d8"/>`, '#fbe9da'),
  // a map of nowhere: a sea, two shores, a dotted coast road
  map: () => svg(`<rect width="1200" height="800" fill="#bfe3f2"/><path d="M0 0 H520 Q470 160 560 300 Q640 420 520 560 Q440 680 520 800 H0Z" fill="#efe3c8"/>
    <path d="M1200 120 Q940 160 900 300 Q860 440 980 520 Q1080 600 1040 800 H1200Z" fill="#efe3c8"/><path d="M120 120 Q260 200 220 360 M300 560 Q380 620 340 720" stroke="#cbb994" stroke-width="10" fill="none"/>
    <circle cx="200" cy="260" r="60" fill="#cfe0b4"/><circle cx="1080" cy="380" r="70" fill="#cfe0b4"/><path d="M60 700 Q600 420 1140 660" stroke="#ffffff" stroke-width="6" stroke-dasharray="14 16" fill="none" opacity="0.7"/>`, '#bfe3f2'),
};

/** a placeholder picture as SVG text */
export const pictureSvg = (kind: PictureKind) => DRAWINGS[kind]().replace(/\s*\n\s*/g, ' ');
/** the asset id and file of a placeholder picture in a template's project */
export const pictureId = (kind: PictureKind) => `picture-${kind}`;
export const picturePath = (kind: PictureKind) => `assets/pictures/${kind}.svg`;
