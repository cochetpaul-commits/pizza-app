"use client";

import React, { type CSSProperties } from "react";
import { AtSign, CalendarPlus, CircleHelp, MapPin, Phone, Store, Sun, User } from "lucide-react";
import { BORD, BTN, MAUVAIS, MUTED, OCRE_FONCE, SOMBRE, alpha, foncee, pastille, teinte } from "@/components/ui/charte";
import { ListeEtiquettes } from "@/components/reservations/PiluleEtiquette";
import type { ClientConnu } from "@/components/reservations/commun";
import { accordEnClair, memeAdresse } from "@/lib/reservationsImport";
import { COULEUR_TEINTE, LIBELLE_TEINTE, TEINTES, type CatalogueEtiquettes, type TeinteEtiquette } from "@/lib/reservationsEtiquettes";
import { PHRASE_ACCORD, etatOption, type AccordsPrise } from "@/lib/reservationsPrise";
import { LIBELLE_ORIGINE, LIBELLE_ZONE, type Reservation, type ZoneResa } from "@/lib/reservations";

/**
 * Ce qui aide à repérer une réservation d'un coup d'œil (27/12/2026) : ses étiquettes, sa couleur, son option, d'où elle
 * vient. Partagé par la liste du jour, le plan et la fiche. Une couleur se montre par un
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

const PICTO_ORIGINE = { telephone: Phone, en_ligne: AtSign, sur_place: Store, autre: CircleHelp };
/** D'où elle vient, en un picto, sur une ligne serrée ; le mot se lit au survol et par un lecteur d'écran */
export function PictoOrigine({ origine }: { origine: Reservation["origine"] }) {
  const Picto = PICTO_ORIGINE[origine] ?? CircleHelp, nom = LIBELLE_ORIGINE[origine] ?? LIBELLE_ORIGINE.autre;
  return <span role="img" aria-label={nom} title={nom} style={{ display: "inline-flex", color: MUTED, flex: "none" }}><Picto size={16} aria-hidden="true" /></span>;
}

/** La couleur de chaque zone, la même partout */
const COULEUR_ZONE: Record<ZoneResa, string> = { salle: COULEUR_TEINTE.bleu, pergolas: COULEUR_TEINTE.ocre, jardin: COULEUR_TEINTE.vert };
const QUAND = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
/**
 * Les informations d'une ligne, un picto puis un texte : la zone, ce que le client a demandé, quand la réservation a été
 * prise et par qui. `colonne` : l'une sous l'autre, pictos alignés (volet étroit, demande de Paul du 24/12/2026 d'après
 * Zenchef) ; sinon côte à côte. La zone est sur fond coloré quand le client l'a demandée ; sans fond, c'était sans
 * importance, on peut le déplacer. `reprise` : de quoi reprendre un geste, à la place de la date et du prénom.
 */
export function InfosResa({ r, colonne = false, reprise }: { r: Reservation; colonne?: boolean; reprise?: React.ReactNode }) {
  const prise = r.created_at ? new Date(r.created_at) : null, date = prise && !Number.isNaN(prise.getTime()) ? QUAND.format(prise).replace(",", "") : null;
  const souhait = r.zone_souhaitee ?? null, demandee = !!r.zone && (souhait ?? (r.jardin_souhaite ? "jardin" : null)) === r.zone, ton = r.zone && COULEUR_ZONE[r.zone];
  const info = (cle: string, Picto: typeof MapPin, titre: string, lu: string, texte: string, style: CSSProperties = {}) => (
    <span key={cle} title={titre} style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, maxWidth: "100%", boxSizing: "border-box", minHeight: 19, ...style }}>
      <Picto size={14} aria-hidden="true" style={{ flex: "none" }} /><span className="resa-lu">{lu}</span><span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{texte}</span>
    </span>
  );
  return (
    <span style={{ position: "relative", display: "flex", minWidth: 0, color: MUTED, fontSize: 12.5, lineHeight: 1.35, fontVariantNumeric: "tabular-nums", ...(colonne ? { flex: 1, flexDirection: "column", alignItems: "flex-start", gap: 1 } : { flexWrap: "wrap", alignItems: "center", gap: "2px 12px" }) }}>
      {/* Le fond déborde à gauche : le picto reste aligné sur les autres */}
      {r.zone && ton && info("zone", MapPin, `${LIBELLE_ZONE[r.zone]}${demandee ? ", demandée par le client" : r.zone_souhaitee === null && !r.jardin_souhaite ? ", sans préférence du client" : ""}`, demandee ? "Zone demandée par le client : " : "Zone : ", LIBELLE_ZONE[r.zone],
        demandee ? { background: alpha(ton, 0.16), color: foncee(ton), fontWeight: 600, borderRadius: 6, padding: "0 6px", ...(colonne ? { marginLeft: -6 } : {}) } : {})}
      {souhait && !demandee && info("souhait", MapPin, `Le client a demandé : ${LIBELLE_ZONE[souhait]}`, "", `Voulait ${LIBELLE_ZONE[souhait].toLowerCase()}`, { color: OCRE_FONCE, fontWeight: 600 })}
      {r.jardin_souhaite && r.zone !== "jardin" && info("jardin", Sun, "Installation au jardin si la météo le permet", "", "Jardin si beau")}
      {reprise ?? <>
        {date && info("date", CalendarPlus, `Prise le ${date}`, "Prise le ", date)}
        {r.pris_par && info("par", User, `Prise par ${r.pris_par}`, "Prise par ", r.pris_par)}
      </>}
    </span>
  );
}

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
    const actuel = client ? <div style={AIDE}>Accord actuel : <b style={{ color: SOMBRE }}>{accordEnClair(donne, depuis)}</b>{tombe ? ". L'adresse change : à redemander." : ""}</div> : null;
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
          Accepte nos {cle === "email" ? "e-mails" : "SMS"}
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
  return <>{(["email", "sms"] as const).map(accord)}<div style={AIDE}>Facultatif : cochez seulement si le client dit oui.</div></>;
}
