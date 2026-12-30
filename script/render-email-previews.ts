/**
 * Writes every 10IS email, rendered with sample data, to a folder of .html files.
 *   npx tsx script/render-email-previews.ts [outDir] [en|es|fr|de]
 * Open them in a browser (or at phone width) to check copy and layout before changing a template.
 */
import fs from "fs";
import path from "path";
import { previewEmails } from "../server/email/previews";

const out = path.resolve(process.argv[2] ?? ".data/email-previews");
fs.mkdirSync(out, { recursive: true });
const list = previewEmails(process.argv[3]);
list.forEach((p, i) => {
  const n = String(i + 1).padStart(2, "0");
  fs.writeFileSync(path.join(out, `${n}-${p.id}.html`), p.email.html);
  fs.writeFileSync(path.join(out, `${n}-${p.id}.txt`), `Subject: ${p.email.subject}\nPreheader: ${p.email.preheader}\n\n${p.email.text}\n`);
});
console.log(`Wrote ${list.length} emails to ${out}`);
