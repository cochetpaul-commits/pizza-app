"use client";

import React, { type CSSProperties } from "react";
import { ATTENTION, BON, BORD, BTN, INFO, MAUVAIS, MUTED, OCRE_FONCE, OSWALD, SOMBRE, alpha, pastille, teinte } from "@/components/ui/charte";
import { ListeEtiquettes } from "@/components/reservations/PiluleEtiquette";
import type { ClientConnu } from "@/components/reservations/commun";
import { accordEnClair, memeAdresse } from "@/lib/reservationsImport";
import { COULEUR_TEINTE, LIBELLE_TEINTE, TEINTES, type CatalogueEtiquettes, type TeinteEtiquette } from "@/lib/reservationsEtiquettes";
import { PHRASE_ACCORD, etatOption, type AccordsPrise, type Compteur, type CompteursService } from "@/lib/reservationsPrise";
import { LIBELLE_ORIGINE, type Reservation } from "@/lib/reservations";

/**
 * Ce qui aide à repérer une réservation d'un coup d'œil (27/12/2026) : ses étiquettes, sa couleur, son option, d'où elle
 * vient, et les compteurs du service. Partagé par la liste du jour, le plan et la fiche. Une couleur se montre par un
 * fond teinté ou un point, jamais par une bande sur un côté ; la couleur de l'état reste toujours lisible.
 */
export type InstantParis = { jour: string; heure: string };
const VIDE: CatalogueEtiquettes = { categories: [] };

/** Le fond d'une ligne à la couleur choisie pour la réservation ; rien sans couleur. La pastille garde celle de l'état. */
export const fondCouleur = (couleur: TeinteEtiquette | null | undefined): CSSProperties => (couleur && COULEUR_TEINTE[couleur] ? { background: teinte(COULEUR_TEINTE[couleur], 0.12) } : {});

/** « Option jusqu'au 24/12 à 18:00 » ; en rouge une fois la limite passée. Rien si elle n'est pas sous option. */
export function PastilleOption({ r, instant }: { r: Pick<Reservation, "statut" | "option_jusqu_au">; instant: InstantParis }) {
  const o = etatOption(r, instant);
  return o && <span style={{ ...pastille(o.passee ? MAUVAIS : OCRE_FONCE), whiteSpace: "normal" }}>{o.texte}</span>;
}

/** D'où vient la réservation, en toutes lettres et en retrait */
export const PastilleOrigine = ({ origine }: { origine: Reservation["origine"] }) => <span style={pastille(MUTED)}>{LIBELLE_ORIGINE[origine] ?? LIBELLE_ORIGINE.autre}</span>;

/** Les étiquettes de la réservation, en pilules à la couleur de leur catégorie */
export const EtiquettesResa = ({ r, catalogue, max }: { r: Pick<Reservation, "etiquettes">; catalogue: CatalogueEtiquettes | null; max?: number }) =>
  ((r.etiquettes ?? []).length > 0 ? <ListeEtiquettes catalogue={catalogue ?? VIDE} noms={r.etiquettes ?? []} max={max} /> : null);

/** Une couleur de la palette, ou aucune */
export function ChoixCouleur({ valeur, choisir }: { valeur: TeinteEtiquette | null; choisir: (t: TeinteEtiquette | null) => void }) {
  const style = (actif: boolean, ton: string): CSSProperties => ({ ...BTN, display: "inline-flex", alignItems: "center", gap: 8, minHeight: 44, fontSize: 15, border: `1px solid ${actif ? ton : BORD}`, background: actif ? alpha(ton, 0.12) : "#fff", fontWeight: actif ? 700 : 500 });
  return (
    <div role="group" aria-label="Couleur de la réservation" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      <button type="button" aria-pressed={valeur === null} style={style(valeur === null, SOMBRE)} onClick={() => choisir(null)}>Aucune</button>
      {TEINTES.map((t) => (
        <button key={t} type="button" aria-pressed={valeur === t} style={style(valeur === t, COULEUR_TEINTE[t])} onClick={() => choisir(t)}>
          <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 7, background: COULEUR_TEINTE[t], flex: "none" }} />{LIBELLE_TEINTE[t]}
        </button>
      ))}
    </div>
  );
}

const COMPTEURS: { cle: Compteur; libelle: string; couleur: string }[] = [
  { cle: "aVenir", libelle: "À venir", couleur: INFO }, { cle: "enSalle", libelle: "En salle", couleur: BON },
  { cle: "terminees", libelle: "Terminées", couleur: MUTED }, { cle: "enAttente", libelle: "En attente", couleur: ATTENTION },
];
/** En tête d'un service : réservations et couverts par moment du service ; le total est dans le titre du service */
export function Compteurs({ compteurs, listeAttente, bureau }: { compteurs: CompteursService; /** Réservations en liste d'attente, hors du total */ listeAttente: number; bureau: boolean }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <dl style={{ margin: 0, display: "grid", gridTemplateColumns: `repeat(${bureau ? 4 : 2}, minmax(0, 1fr))`, gap: bureau ? 8 : 6 }}>
        {COMPTEURS.map(({ cle, libelle, couleur }) => {
          const { reservations, couverts } = compteurs[cle];
          return (
            <div key={cle} style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 10, padding: bureau ? "7px 10px" : "4px 10px", minWidth: 0, ...(bureau ? {} : { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 8 }) }}>
              <dt style={{ fontSize: 12, fontWeight: 600, color: MUTED, display: "flex", alignItems: "center", gap: 6 }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: couleur, flex: "none" }} />{libelle}
              </dt>
              <dd style={{ margin: 0, color: SOMBRE, fontVariantNumeric: "tabular-nums" }}>
                <b style={{ fontFamily: OSWALD, fontSize: 18, lineHeight: 1.3 }}>{reservations}</b> <span style={{ fontSize: 12, color: MUTED }}>rés. · {couverts} couv.</span>
              </dd>
            </div>
          );
        })}
      </dl>
      {listeAttente > 0 && <span style={{ fontSize: 12.5, color: MUTED }}>{listeAttente} en liste d&apos;attente, hors du total.</span>}
    </div>
  );
}

/**
 * Les accords du client, demandés à la prise : e-mails et SMS d'information. Rien n'est coché d'avance. Un accord déjà
 * donné se lit avec sa date ; il ne se retire que par son bouton, et la page dit ce qui sera fait à l'enregistrement.
 */
export function AccordsClient({ client, touches, changer, adresse, telephone, adresseChange }: {
  client: ClientConnu | null; touches: AccordsPrise; changer: (a: AccordsPrise) => void;
  /** L'adresse de la réservation (vide : aucune) ; un numéro valable est noté (l'accord se range sur la fiche du client, qui en a besoin) */
  adresse: string; telephone: boolean;
  /** L'adresse saisie n'est plus celle de la fiche : l'accord donné pour l'ancienne tombera */
  adresseChange: boolean;
}) {
  const poser = (cle: "email" | "sms", v: boolean | undefined) => { const suite = { ...touches }; if (v === undefined) delete suite[cle]; else suite[cle] = v; changer(suite); };
  const AIDE: CSSProperties = { color: MUTED, fontSize: 13, lineHeight: 1.45 };
  const accord = (cle: "email" | "sms") => {
    const nom = cle === "email" ? "E-mails d'information" : "SMS d'information";
    const donne = cle === "email" ? client?.optin_email === true : client?.optin_sms === true, depuis = cle === "email" ? client?.optin_email_le : client?.optin_sms_le;
    const tombe = cle === "email" && donne && adresseChange, manque = !telephone ? "Il faut d'abord un numéro de téléphone." : cle === "email" && !adresse.trim() ? "Il faut d'abord une adresse e-mail." : null;
    const actuel = client ? <div style={AIDE}>Accord actuel : <b style={{ color: SOMBRE }}>{accordEnClair(donne, depuis)}</b>{tombe ? ". L'adresse change : cet accord tombera, redemandez-le." : ""}</div> : null;
    if (donne && !tombe) {
      return (
        <div key={cle} style={{ display: "grid", gap: 6, justifyItems: "start" }}>
          <b style={{ fontSize: 15 }}>{nom}</b>{actuel}
          {touches[cle] === false
            ? <><span role="status" style={{ ...AIDE, color: MAUVAIS, fontWeight: 600 }}>L&apos;accord sera retiré à l&apos;enregistrement.</span><button type="button" style={{ ...BTN, minHeight: 44 }} onClick={() => poser(cle, undefined)}>Garder l&apos;accord</button></>
            : <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={() => poser(cle, false)}>Le client retire son accord</button>}
        </div>
      );
    }
    return (
      <div key={cle} style={{ display: "grid", gap: 4 }}>
        <label style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 44, fontSize: 15, fontWeight: 600, cursor: manque ? "default" : "pointer", color: manque ? MUTED : SOMBRE }}>
          <input type="checkbox" checked={!manque && touches[cle] === true} disabled={!!manque} onChange={(e) => poser(cle, e.target.checked ? true : undefined)} style={{ width: 22, height: 22, flex: "none", margin: 0 }} />
          Le client accepte les {cle === "email" ? "e-mails" : "SMS"} d&apos;information
        </label>
        <div style={AIDE}>À lui dire : {PHRASE_ACCORD[cle]}</div>
        {actuel}
        {cle === "email" && !manque && touches.email === true && client?.email && !memeAdresse(client.email, adresse) && (
          <div role="status" style={{ ...AIDE, color: OCRE_FONCE, fontWeight: 600, overflowWrap: "anywhere" }}>La fiche du client porte une autre adresse ({client.email}) : elle sera remplacée par celle de la réservation.</div>
        )}
        {manque && <div style={AIDE}>{manque}</div>}
      </div>
    );
  };
  return <>{(["email", "sms"] as const).map(accord)}<div style={AIDE}>Facultatif. Ne cochez que si le client a dit oui : son accord et la date du jour sont notés sur sa fiche. Sans rapport avec l&apos;e-mail de confirmation de sa réservation.</div></>;
}
