/* global console, process, fetch, URL */
// Signale les pages du site aux moteurs IndexNow (Bing, Yandex, Seznam, Naver…) : à lancer après chaque déploiement.
// Bing alimente aussi la recherche de ChatGPT et Copilot. Aucun compte n'est nécessaire : la clé publique est le
// fichier public/<clé>.txt servi à la racine du site.
// Usage : node apps/web/scripts/indexnow.mjs https://ranksight.fr
import fs from "node:fs";
import path from "node:path";

const site = (process.argv[2] ?? process.env.WEB_URL ?? "").replace(/\/+$/, "");
if (!/^https:\/\//.test(site)) {
  console.error("Adresse du site attendue, par exemple : node apps/web/scripts/indexnow.mjs https://ranksight.fr");
  process.exit(1);
}
const publicDir = path.resolve(import.meta.dirname, "..", "public");
const keyFile = fs.readdirSync(publicDir).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) {
  console.error("Fichier de clé IndexNow introuvable dans apps/web/public.");
  process.exit(1);
}
const key = keyFile.replace(/\.txt$/, "");

const sitemap = await fetch(`${site}/sitemap.xml`).then((r) => r.text());
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => u.startsWith(site));
if (!urls.length) {
  console.error("Aucune adresse trouvée dans le plan du site.");
  process.exit(1);
}

const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: new URL(site).host, key, keyLocation: `${site}/${keyFile}`, urlList: urls }),
});
// 200 : reçu ; 202 : reçu, clé en cours de vérification ; 403 : clé introuvable sur le site (pas encore déployée ?)
console.log(`IndexNow : ${res.status} ${res.statusText} pour ${urls.length} adresses`);
process.exitCode = res.status === 200 || res.status === 202 ? 0 : 1;
