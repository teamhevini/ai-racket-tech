import type { Express } from "express";
import type { Server } from "http";
import path from "path";
import fs from "fs/promises";
import { seoHtml } from "./seo/render";

export async function setupVite(server: Server, app: Express): Promise<void> {
  const { createServer } = await import("vite");
  const vite = await createServer({
    configFile: path.resolve(process.cwd(), "vite.config.ts"),
    server: {
      middlewareMode: true,
      hmr: { server },
    },
    // We serve index.html ourselves so dev gets the same per-page SEO as production.
    appType: "custom",
  });
  app.use(vite.middlewares);
  app.use(
    "*",
    seoHtml(async (req) => {
      const raw = await fs.readFile(path.resolve(process.cwd(), "client/index.html"), "utf8");
      return vite.transformIndexHtml(req.originalUrl, raw);
    }),
  );
}
