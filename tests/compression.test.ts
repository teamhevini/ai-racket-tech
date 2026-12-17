import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import fs from "fs";
import http from "http";
import type { AddressInfo } from "net";
import os from "os";
import path from "path";
import Stripe from "stripe";
import { brotliDecompressSync, gunzipSync } from "zlib";
import { compressResponses, writeCompressedCopies } from "../server/compress";
import { serveStatic } from "../server/static";
import { storage } from "../server/storage";
import { setStripeForTests } from "../server/routes/billing";
import { getApp } from "./helpers";

const chat = vi.hoisted(() => ({ stream: null as null | (() => AsyncGenerator<unknown>) }));
vi.mock("../server/recommend-engine", async (original) => ({
  ...(await original<typeof import("../server/recommend-engine")>()),
  aiConfigured: () => true,
  getOpenAI: () => ({ chat: { completions: { create: async () => chat.stream!() } } }),
}));

const servers: http.Server[] = [];
async function listen(app: express.Express): Promise<number> {
  const server = http.createServer(app);
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return (server.address() as AddressInfo).port;
}

/** A plain request that hands back the bytes exactly as sent (fetch would unpack them). */
function raw(port: number, url: string, headers: Record<string, string> = {}, method = "GET") {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const req = http.request({ port, host: "127.0.0.1", path: url, method, headers }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (c) => parts.push(c));
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
    });
    req.on("error", reject).end();
  });
}

const CHROME = { "Accept-Encoding": "gzip, deflate, br, zstd" };
const JS = `export const words = ${JSON.stringify(Array.from({ length: 400 }, (_, i) => `string ${i % 7}`))};`;
const PNG = Buffer.alloc(4000, 1);
let dist: string;
let site: number;
let appPort: number;

beforeAll(async () => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), "10is-dist-"));
  fs.mkdirSync(path.join(dist, "assets"));
  const write = (name: string, data: string | Buffer) => fs.writeFileSync(path.join(dist, name), data);
  write("assets/index-abc123.js", JS);
  write("assets/tiny-abc123.js", "export {};");
  write("assets/racket-abc123.glb", Buffer.alloc(4000, 2));
  write("assets/photo-abc123.webp", PNG);
  write("assets/font-abc123.woff2", PNG);
  write("og.png", PNG);
  write("sw.js", JS);
  write("index.html", `<html><head><!--seo:head--><title>x</title><!--/seo:head--></head><body><!--seo:body--></body></html>`);
  await writeCompressedCopies(dist);

  const api = await getApp();
  appPort = await listen(api);
  const web = express();
  web.use(compressResponses());
  serveStatic(web, dist);
  site = await listen(web);
});

afterAll(async () => {
  setStripeForTests(null);
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
  fs.rmSync(dist, { recursive: true, force: true });
});

describe("built files", () => {
  it("sends a built JS file as brotli when the browser accepts it, still cached for a year", async () => {
    const res = await raw(site, "/assets/index-abc123.js", CHROME);
    expect(res.status).toBe(200);
    expect(res.headers["content-encoding"]).toBe("br");
    expect(res.headers["content-type"]).toMatch(/javascript/);
    expect(res.headers.vary).toMatch(/accept-encoding/i);
    expect(res.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(res.body.length).toBeLessThan(JS.length / 4);
    expect(brotliDecompressSync(res.body).toString()).toBe(JS);
  });

  it("sends gzip to a browser without brotli, and the original to one that accepts neither", async () => {
    const gz = await raw(site, "/assets/index-abc123.js", { "Accept-Encoding": "gzip, br;q=0" });
    expect(gz.headers["content-encoding"]).toBe("gzip");
    expect(gunzipSync(gz.body).toString()).toBe(JS);

    const plain = await raw(site, "/assets/index-abc123.js");
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expect(plain.headers.vary).toMatch(/accept-encoding/i);
    expect(plain.body.toString()).toBe(JS);
  });

  it("keeps the short cache on files without a hash, and answers 304 when nothing changed", async () => {
    const sw = await raw(site, "/sw.js", CHROME);
    expect(sw.headers["content-encoding"]).toBe("br");
    expect(sw.headers["cache-control"]).toBe("public, max-age=0");
    expect((await raw(site, "/sw.js", { ...CHROME, "If-None-Match": sw.headers.etag! })).status).toBe(304);
  });

  it("compresses 3D models, and leaves pictures, fonts and tiny files alone", async () => {
    const glb = await raw(site, "/assets/racket-abc123.glb", CHROME);
    expect(glb.headers["content-encoding"]).toBe("br");
    expect(glb.headers["content-type"]).toBe("model/gltf-binary");
    for (const url of ["/assets/photo-abc123.webp", "/assets/font-abc123.woff2", "/og.png", "/assets/tiny-abc123.js"]) {
      const res = await raw(site, url, CHROME);
      expect(res.status, url).toBe(200);
      expect(res.headers["content-encoding"], url).toBeUndefined();
    }
  });
});

describe("pages and API answers", () => {
  it("compresses a page that is filled in per address", async () => {
    const res = await raw(site, "/", CHROME);
    expect(res.status).toBe(200);
    expect(res.headers["content-encoding"]).toBe("br");
    expect(brotliDecompressSync(res.body).toString()).toContain("<title>10IS");
  });

  it("compresses a long JSON answer", async () => {
    const res = await raw(appPort, "/api/strings", CHROME);
    expect(res.status).toBe(200);
    expect(res.headers["content-encoding"]).toBe("br");
    expect(JSON.parse(brotliDecompressSync(res.body).toString())).toBeTruthy();
  });
});

describe("what compression must not break", () => {
  it("the AI chat still arrives piece by piece, uncompressed", async () => {
    const base = `http://127.0.0.1:${appPort}`;
    const email = `stream${Date.now()}@example.com`;
    const json = { "Content-Type": "application/json", ...CHROME };
    const signup = await fetch(`${base}/api/auth/signup`, {
      method: "POST",
      headers: json,
      body: JSON.stringify({ email, password: "correct-horse", firstName: "Test", lastName: "Player", emailMarketing: false }),
    });
    expect(signup.status).toBe(201);
    const headers = { ...json, Cookie: signup.headers.get("set-cookie")!.split(";")[0] };
    await storage.setUserTier((await storage.getUserByEmail(email))!.id, "club");
    const conv = await (await fetch(`${base}/api/conversations`, { method: "POST", headers, body: "{}" })).json();

    // The second piece is held back until the first has been read: a buffered answer would never get there.
    let release!: () => void;
    const firstWasRead = new Promise<void>((r) => (release = r));
    chat.stream = async function* () {
      yield { choices: [{ delta: { content: "first" } }] };
      await firstWasRead;
      yield { choices: [{ delta: { content: "second" } }] };
    };
    const res = await fetch(`${base}/api/conversations/${conv.id}/messages`, { method: "POST", headers, body: JSON.stringify({ content: "hi" }) });
    expect(res.headers.get("content-type")).toMatch(/text\/event-stream/);
    expect(res.headers.get("content-encoding")).toBeNull();
    const reader = res.body!.getReader();
    const text = new TextDecoder();
    const first = text.decode((await reader.read()).value);
    expect(first).toContain("first");
    expect(first).not.toContain("second");
    release();
    let rest = "";
    for (let r = await reader.read(); !r.done; r = await reader.read()) rest += text.decode(r.value);
    expect(rest).toContain("second");
    expect(rest).toContain('"done":true');
  });

  it("the Stripe webhook still checks the signature against the exact bytes Stripe sent", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    const stripe = new Stripe("sk_test_dummy");
    setStripeForTests(stripe);
    // Odd spacing on purpose: re-made JSON would not match the signature.
    const payload = '{ "id":"evt_1",   "object":"event", "type":"customer.created", "data":{ "object":{} } }';
    const send = (body: string) =>
      fetch(`http://127.0.0.1:${appPort}/api/webhooks/stripe`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...CHROME,
          "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_test" }),
        },
        body,
      });
    try {
      expect((await send(payload)).status).toBe(200);
      expect((await send(payload.replace("evt_1", "evt_2"))).status).toBe(400);
    } finally {
      delete process.env.STRIPE_WEBHOOK_SECRET;
    }
  });
});
