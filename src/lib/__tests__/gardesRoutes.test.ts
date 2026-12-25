import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { hasPermission } from "@/lib/permissions";

/**
 * Garde-fou des accès (25/12/2026, discussion Sécurité). Le filtre global vérifie seulement qu'un compte est
 * connecté : chaque route doit donc porter son propre contrôle. Ce test échoue dès qu'une route n'en appelle aucun.
 * Il ne prouve pas que le contrôle est le bon (rôle, établissement) : cela reste à relire à chaque nouvelle route.
 */
const RACINE = path.join(process.cwd(), "src/app/api");
const GARDE = /roleDenied|responsableStock|etabAccessDenied|adminAppelant|callerProfile|[cC]ronUnauthorized|cronOrAdminUnauthorized|getEtablissement|resolveEtabId|permissionRefusee|appelantActif|montantsAutorises|accesCloture|accesReservations|auth\.getUser/;

/** Routes ouvertes exprès, sans compte : la même liste que src/middleware.ts. En ajouter une se décide avec Paul. */
const OUVERTES = [
  "client-error/route.ts", // plantages du navigateur, taille bornée, aucune lecture
  "public/appels/route.ts", // appels envoyés par Ubefone : code secret de 256 bits dans l'adresse, écriture seule, 404 tant que la table manque
  "public/reservations/route.ts", // réservation en ligne, fermée tant que le réglage n'est pas activé
  "public/reservations/suivi/route.ts", // suivi par le client, jeton secret
  "version/route.ts", // numéro de version, aucune donnée
  "widget/ca/route.ts", // jeton propre au widget, vérifié dans la route
];

function routes(dossier: string): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dossier, e.name);
    return e.isDirectory() ? routes(p) : e.name === "route.ts" ? [p] : [];
  });
}

describe("gardes des routes serveur", () => {
  const sansGarde = routes(RACINE).filter((f) => !GARDE.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(RACINE, f).split(path.sep).join("/")).sort();

  it("toute route porte un contrôle, sauf les routes ouvertes exprès", () => {
    expect(sansGarde).toEqual(OUVERTES);
  });

  it("un équipier n'a par défaut ni les montants ni la modification des fiches", () => {
    expect(hasPermission("equipier", "performances.show_money")).toBe(false);
    expect(hasPermission("equipier", "operations.edit_recettes")).toBe(false);
    expect(hasPermission("equipier", "operations.recettes")).toBe(true);
    expect(hasPermission("equipier", "operations.edit_recettes", { "operations.edit_recettes": true })).toBe(true);
    expect(hasPermission("manager", "performances.show_money", { "performances.show_money": false })).toBe(false);
  });
});
