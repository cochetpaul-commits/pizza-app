// Fichier unique : concatène src/*.js dans l'ordre de .clasp.json (filePushOrder) en un seul fichier à coller dans
// l'éditeur Apps Script quand clasp n'est pas disponible. Sortie : dist/factures-drive.gs (en-tête avec la version).
//   npm run unique
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const racine = path.join(__dirname, "..");
const clasp = JSON.parse(fs.readFileSync(path.join(racine, ".clasp.json"), "utf8"));
const ordre = clasp.filePushOrder.map((f) => path.join(racine, f));
const restants = fs.readdirSync(path.join(racine, "src")).filter((f) => f.endsWith(".js")).sort().map((f) => path.join(racine, "src", f)).filter((f) => !ordre.includes(f));
const fichiers = ordre.concat(restants);

const config = fs.readFileSync(path.join(racine, "src", "00_config.js"), "utf8");
const m = config.match(/var VERSION = "([^"]+)"/);
if (!m) throw new Error("VERSION introuvable dans src/00_config.js");
const version = m[1];

let sortie = "// ============================================================================\n"
  + "// iFratelli - Factures Drive, version " + version + " : FICHIER UNIQUE généré par tools/fichier_unique.js\n"
  + "// (ne pas modifier ici : modifier src/ puis relancer « npm run unique »). Fichiers, dans l'ordre :\n"
  + fichiers.map((f) => "//   " + path.relative(racine, f)).join("\n") + "\n"
  + "// ============================================================================\n";
for (const f of fichiers) sortie += "\n// ---------------------------------------------------------------- " + path.relative(racine, f) + "\n\n" + fs.readFileSync(f, "utf8").replace(/\s*$/, "\n");

new vm.Script(sortie, { filename: "factures-drive.gs" });   // contrôle de syntaxe
fs.mkdirSync(path.join(racine, "dist"), { recursive: true });
const cible = path.join(racine, "dist", "factures-drive.gs");
fs.writeFileSync(cible, sortie);
console.log("Fichier unique v" + version + " : " + path.relative(racine, cible) + " (" + fichiers.length + " fichiers, " + sortie.split("\n").length + " lignes)");
