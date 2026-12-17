// Trims and shrinks the flat front picture: PW=/path/to/node_modules node script/solution-one/front.mjs front.png
import { createRequire } from "node:module";
import path from "node:path";
const sharp = createRequire(path.join(process.env.PW ?? path.resolve("node_modules"), "x.js"))("sharp");
const r = await sharp(await sharp(process.argv[2]).trim({ background: "#00000000", threshold: 1 }).toBuffer()).resize({ height: 700 }).webp({ quality: 80, alphaQuality: 85, effort: 6 }).toFile("client/src/assets/solution-one/front-white.webp");
console.log(`${r.width}x${r.height}`, Math.round(r.size / 1024), "KB");
