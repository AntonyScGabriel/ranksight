// Textes du site sans traduction anglaise : chaque t("…") / tr("…") du code absent de i18n/en.json.
// Usage : npm run i18n:check -w @ranksight/web (code de sortie 1 s'il en manque).
/* global console, process */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const en = JSON.parse(fs.readFileSync(path.join(root, "i18n", "en.json"), "utf8"));
const missing = new Map();
const CALL = /\btr?\(\s*("(?:[^"\\]|\\.)*")/g;

(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!["node_modules", ".next", "i18n", "public", "e2e", "scripts"].includes(e.name)) walk(p);
    } else if (/\.tsx?$/.test(e.name) && p !== path.join(root, "lib", "i18n.ts")) {
      const src = fs.readFileSync(p, "utf8");
      for (const m of src.matchAll(CALL)) {
        const fr = JSON.parse(m[1]);
        // Textes sans lettre accentuée ni mot français courant : souvent identiques en anglais (noms, sigles)
        if (!(fr in en) && /[àâçéèêëîïôûùœ«»]|\b(le|la|les|des|du|une|est|pour|avec|dans|ton|tes|un|et|ou)\b/i.test(fr)) {
          missing.set(fr, path.relative(root, p));
        }
      }
    }
  }
})(root);

for (const [fr, file] of missing) console.log(`${file} : ${fr}`);
console.log(missing.size ? `\n${missing.size} texte(s) à traduire dans i18n/en.json` : "Tous les textes ont leur traduction anglaise.");
process.exitCode = missing.size ? 1 : 0;
