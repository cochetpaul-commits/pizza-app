"use client";

import React, { type CSSProperties } from "react";
import { ATTENTION, MAUVAIS, MUTED, OSWALD, SOMBRE, pastille } from "@/components/ui/charte";
import { afficherTelephone, nomComplet } from "@/lib/reservations";
import type { AppelVu, Situation } from "@/lib/reservationsAppels";
import { COULEUR_TEINTE } from "@/lib/reservationsEtiquettes";
import type { NiveauHabitue } from "@/lib/reservationsNiveaux";
import { PiluleEtiquette } from "@/components/reservations/PiluleEtiquette";
import { TagAbsence, TagFrequence, TagStatut } from "@/components/reservations/TagsClient";

/** Ce qu'on sait de qui appelle, dit pareil dans le bandeau et dans la liste des appels */
const LIBELLE_SITUATION: Record<Situation, string> = { sonne: "Appel entrant", en_ligne: "En ligne", repondu: "Appel terminé", manque: "Appel manqué" };
export const libelleAppel = (a: Pick<AppelVu, "situation" | "essai" | "finiLe">): string => (a.essai && a.finiLe ? "Essai terminé" : LIBELLE_SITUATION[a.situation]);
const jourEnClair = (jour: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", ...(jour.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: "numeric" }) });
export const nomAppel = (a: AppelVu): string | null => (a.client ? nomComplet(a.client) : a.prochaine ? nomComplet(a.prochaine) : null);

export function QuiAppelle({ appel: a, niveaux, grand = false }: { appel: AppelVu; niveaux: readonly NiveauHabitue[]; grand?: boolean }) {
  const nom = nomAppel(a), numero = a.telephone ? afficherTelephone(a.telephone) : "Numéro masqué", ligne: CSSProperties = { fontSize: grand ? 13.5 : 13, color: MUTED, lineHeight: 1.4 };
  return (
    <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 8px" }}>
        <span style={{ fontFamily: grand ? OSWALD : "inherit", fontWeight: 700, fontSize: grand ? 21 : 15, lineHeight: 1.2, color: SOMBRE, overflowWrap: "anywhere" }}>{nom || numero}</span>
        {a.client && <><TagStatut niveaux={niveaux} venues={a.client.visites} court={!grand} /><TagFrequence frequence={a.client.frequence} court={!grand} />
          {a.client.etiquettes.map((e) => <PiluleEtiquette key={e.nom} nom={e.nom} couleur={COULEUR_TEINTE[e.couleur]} />)}
          {a.client.bloque && <span style={pastille(MAUVAIS)}>Client bloqué</span>}<TagAbsence absence={a.client.absence} /></>}
        {!a.client && a.telephone && <span style={pastille(ATTENTION)}>{a.prochaine ? "Sans fiche client" : "Numéro inconnu"}</span>}
        {a.essai && <span style={pastille(MUTED)}>Essai</span>}
      </div>
      {nom && <div style={ligne}>{numero}{a.client && ` · ${a.client.visites === 0 ? "pas encore venu" : `${a.client.visites} visite${a.client.visites > 1 ? "s" : ""}`}${a.client.derniereVenue ? `, la dernière notée le ${jourEnClair(a.client.derniereVenue)}` : ""}`}</div>}
      {a.prochaine && <div style={{ ...ligne, color: SOMBRE, fontWeight: 600 }}>Réservation {jourEnClair(a.prochaine.jour)} à {a.prochaine.heure.replace(":", " h ")}, {a.prochaine.couverts} couvert{a.prochaine.couverts > 1 ? "s" : ""}</div>}
    </div>
  );
}
