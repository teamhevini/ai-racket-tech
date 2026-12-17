import compression from "compression";
import type { NextFunction, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { promisify } from "util";
import { brotliCompress, constants, gzip } from "zlib";

/**
 * Smaller downloads. Built files get .br and .gz copies once, at build time, at the strongest
 * setting; pages and API answers are compressed as they are sent. Pictures and fonts are left
 * alone: they are already compressed.
 */

/** File types worth compressing at build time. */
const FILES = /\.(js|mjs|css|html|json|webmanifest|svg|txt|xml|glb)$/i;
/** The same, by content type, for live answers. Never text/event-stream: the AI chat must arrive word by word. */
const TYPES = /^(text\/(html|css|javascript|plain|xml|csv)|application\/(json|javascript|xml|ld\+json|manifest\+json)|image\/svg\+xml|model\/gltf-binary)\s*(;|$)/i;
/** Below this, compression saves nothing worth the work. */
const MIN_BYTES = 1024;

const ENCODINGS = [
  { name: "br", ext: ".br" },
  { name: "gzip", ext: ".gz" },
] as const;

/** Compresses pages and API answers as they are sent. Only touches responses, never request bodies. */
export const compressResponses = () =>
  compression({
    threshold: MIN_BYTES,
    filter: (_req, res) => TYPES.test(String(res.getHeader("Content-Type") ?? "")),
  });

function listFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full) : [full];
  });
}

/** Build step: writes a .br and .gz copy next to every file that gets smaller. */
export async function writeCompressedCopies(dir: string): Promise<{ files: number; before: number; after: number }> {
  const total = { files: 0, before: 0, after: 0 };
  // index.html is only a template: every page is filled in, then compressed live.
  const files = listFiles(dir).filter((f) => FILES.test(f) && f !== path.join(dir, "index.html"));
  await Promise.all(
    files.map(async (file) => {
      const raw = await fs.promises.readFile(file);
      if (raw.length < MIN_BYTES) return;
      const [br, gz] = await Promise.all([
        promisify(brotliCompress)(raw, {
          params: { [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length },
        }),
        promisify(gzip)(raw, { level: constants.Z_BEST_COMPRESSION }),
      ]);
      if (br.length >= raw.length || gz.length >= raw.length) return;
      await Promise.all([fs.promises.writeFile(`${file}.br`, br), fs.promises.writeFile(`${file}.gz`, gz)]);
      total.files += 1;
      total.before += raw.length;
      total.after += br.length;
    }),
  );
  return total;
}

/**
 * Sends the .br or .gz copy when the browser accepts it; otherwise the next handler sends the original.
 * Copies are listed once at startup, so a request can only ever reach a file the build made.
 */
export function serveCompressedCopies(dir: string) {
  const copies = new Set(listFiles(dir).map((f) => `/${path.relative(dir, f).split(path.sep).join("/")}`));
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    const file = req.path;
    if (!ENCODINGS.some((e) => copies.has(file + e.ext))) return next();
    // Both versions live at one address, so caches must keep them apart.
    res.vary("Accept-Encoding");
    const encoding = ENCODINGS.find((e) => copies.has(file + e.ext) && req.acceptsEncodings(e.name));
    if (!encoding) return next();
    res.type(path.extname(file));
    res.setHeader("Content-Encoding", encoding.name);
    const hashed = file.startsWith("/assets/");
    res.sendFile(file + encoding.ext, { root: dir, immutable: hashed, maxAge: hashed ? "1y" : 0 }, (err) => {
      if (!err || res.headersSent) return;
      // The copy could not be read: fall back to the original file.
      res.removeHeader("Content-Encoding");
      next();
    });
  };
}
