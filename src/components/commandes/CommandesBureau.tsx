"use client";

import React, { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { OSWALD } from "@/components/TuileProduit";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { TableauMobile } from "@/components/ui/TableauMobile";
import { BoutonLitiges } from "@/components/commandes/Litiges";
import { useVoirMontants } from "@/lib/useVoirMontants";

/**
 * Commandes, présentation bureau (09/10/2026, maquette validée) : compteurs détaillés, puis un tableau plat
 * des commandes (brouillons, à recevoir, historique récent) ou, au choix, trois accordéons colorés ;
 * un clic sur une ligne ouvre la commande dans le volet de droite avec ses articles et les actions de
 * son statut. L'éditeur de commande (choix des produits, quantités) reste la page actuelle, ouverte
 * par « Ouvrir la commande ». Depuis le 10/10/2026, le téléphone utilise le même écran : tuiles sur deux
 * colonnes, lignes en trois colonnes (fournisseur + statut · date, total, chevron), volet en feuille du bas.
 */

export type CommandeLigne = {
  id: string;
  supplier_id?: string;
  supplier_name: string;
  status: string;
  created_at: string;
  nb_articles?: number;
  total_ht: number;
  email_sent_at?: string | null;
  /** Facture importée alors que la commande n'est pas réceptionnée : à pointer avec la facture en face */
  facture_arrivee?: boolean;
};
export type ArticleCommande = { id: string; name: string; quantite: number; unite: string; total_ligne_ht: number | null };
type Section = "en_cours" | "a_recevoir" | "historique";

const BORD = "#ddd6c8";
const MUTED = "#6f6a61";
const FAIBLE = "#a39d92";
const BRUN = "#A0845C";
const VERT = "#4a6741";
const GRIS = "#939597";
const TH_PLAT: CSSProperties = { background: "#faf7f1", textAlign: "left", fontSize: 10.5, letterSpacing: ".08em", textTransform: "uppercase", color: FAIBLE, padding: "8px 16px", borderBottom: `1px solid ${BORD}`, fontWeight: 600, whiteSpace: "nowrap" };
const TD_PLAT: CSSProperties = { padding: "11px 16px", borderBottom: "1px solid #f0ebe2", verticalAlign: "middle", fontSize: 13 };
/** Tableaux dans les accordéons (maquette) : en-tête en petites capitales discrètes, lignes plus serrées */
const TH_SEC: CSSProperties = { ...{ background: "#faf7f1", textAlign: "left", fontSize: 10.5, letterSpacing: ".08em", textTransform: "uppercase", color: FAIBLE, padding: "8px 14px", borderBottom: `1px solid ${BORD}`, fontWeight: 600, whiteSpace: "nowrap" } };
const TD_SEC: CSSProperties = { padding: "10px 14px", borderBottom: "1px solid #f0ebe2", verticalAlign: "middle", fontSize: 13 };
const BTN: CSSProperties = { height: 36, padding: "0 14px", borderRadius: 10, border: `1px solid ${BORD}`, background: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a", whiteSpace: "nowrap" };
const PETIT: CSSProperties = { fontSize: 12, fontWeight: 600, padding: "5px 10px", borderRadius: 8, border: `1px solid ${BORD}`, background: "#fff", cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a", whiteSpace: "nowrap" };

const euros = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const nombre = (n: number) => n.toLocaleString("fr-FR");

// Affichage plat ou par section, mémorisé sur l'appareil (même mécanique que la Base produits)
const CLE = "commandes:affichage";
const abonnes = new Set<() => void>();
const lire = (): "plat" | "sections" => { try { return localStorage.getItem(CLE) === "sections" ? "sections" : "plat"; } catch { return "plat"; } };
const ecrire = (v: "plat" | "sections") => { try { localStorage.setItem(CLE, v); } catch { /* navigation privée */ } abonnes.forEach((f) => f()); };
const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };

function Chip({ fond, couleur, children }: { fond: string; couleur: string; children: ReactNode }) {
  return <span style={{ display: "inline-block", fontSize: 11.5, fontWeight: 700, padding: "3px 9px", borderRadius: 999, whiteSpace: "nowrap", background: fond, color: couleur }}>{children}</span>;
}

export type CommandesBureauProps = {
  /** Ordinateur ou iPad ; sinon téléphone (tuiles compactes, lignes resserrées, « Commander » dans la barre du bas) */
  bureau?: boolean;
  accent: string;
  /** Brouillons et commandes en attente de validation */
  enCours: CommandeLigne[];
  /** Validées / envoyées, pas encore reçues */
  aRecevoir: CommandeLigne[];
  /** Reçues et annulées récentes */
  recentes: CommandeLigne[];
  articles: Record<string, ArticleCommande[] | "loading">;
  chargerArticles: (id: string) => void;
  couleurFournisseur: (nom: string) => string;
  libelleStatut: Record<string, string>;
  couleurStatut: Record<string, string>;
  fmtDate: (iso: string) => string;
  peutEnvoyer: (supplierId: string | null | undefined) => boolean;
  saving: boolean;
  sendingEmail: boolean;
  onCommander: () => void;
  onOuvrir: (c: CommandeLigne) => void;
  onPdf: (c: CommandeLigne) => void;
  onEnvoyer: (c: CommandeLigne) => void;
  onValider: (c: CommandeLigne) => void;
  onSupprimer: (c: CommandeLigne) => void;
  onModifier: (c: CommandeLigne) => void;
  onRenvoyer: (c: CommandeLigne) => void;
  onPointer: (c: CommandeLigne) => void;
};

/** Nom du fournisseur sans la mention « précommande » ajoutée au libellé de la commande */
const nomFournisseur = (c: CommandeLigne) => c.supplier_name.replace(/ — précommande$/, "");

export function CommandesBureau(p: CommandesBureauProps) {
  const bureau = p.bureau ?? true;
  // Montants réservés aux administrateurs et managers (05/11/2026)
  const voirMontants = useVoirMontants();
  const affichage = useSyncExternalStore(abonner, lire, () => "plat" as const);
  const [ouverteId, setOuverteId] = useState<string | null>(null);
  const [sectionsFermees, setSectionsFermees] = useState<Set<Section>>(() => new Set(["historique"]));

  // Filtre par fournisseur (16/12/2026) : tuiles, liste et accordéons suivent le fournisseur choisi
  const [fournisseur, setFournisseur] = useState("");
  const fournisseurs = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of [...p.enCours, ...p.aRecevoir, ...p.recentes]) n.set(nomFournisseur(c), (n.get(nomFournisseur(c)) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
  }, [p.enCours, p.aRecevoir, p.recentes]);
  // Un fournisseur qui n'a plus de commande ne laisse pas la liste vide
  const choisi = fournisseurs.some(([f]) => f === fournisseur) ? fournisseur : "";
  const enCours = useMemo(() => (choisi ? p.enCours.filter((c) => nomFournisseur(c) === choisi) : p.enCours), [p.enCours, choisi]);
  const aRecevoir = useMemo(() => (choisi ? p.aRecevoir.filter((c) => nomFournisseur(c) === choisi) : p.aRecevoir), [p.aRecevoir, choisi]);
  const recentes = useMemo(() => (choisi ? p.recentes.filter((c) => nomFournisseur(c) === choisi) : p.recentes), [p.recentes, choisi]);

  const section = (c: CommandeLigne): Section =>
    enCours.some((x) => x.id === c.id) ? "en_cours" : aRecevoir.some((x) => x.id === c.id) ? "a_recevoir" : "historique";
  const toutes = useMemo(
    () => [...enCours, ...aRecevoir, ...recentes].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [enCours, aRecevoir, recentes],
  );
  // La commande ouverte suit la liste (statut changé, supprimée) : on ne garde que son id
  const ouverte = useMemo(() => (ouverteId ? toutes.find((c) => c.id === ouverteId) ?? null : null), [toutes, ouverteId]);
  const chargerArticles = p.chargerArticles;
  useEffect(() => { if (ouverte?.id) chargerArticles(ouverte.id); }, [ouverte?.id, chargerArticles]);

  const debutMois = new Date(); debutMois.setDate(1); debutMois.setHours(0, 0, 0, 0);
  const recuesMois = recentes.filter((c) => c.status === "recue" && new Date(c.created_at) >= debutMois);
  const brouillons = enCours.filter((c) => c.status === "brouillon");
  const enAttente = enCours.filter((c) => c.status === "en_attente");
  const noms = (l: CommandeLigne[]) => l.map((c) => c.supplier_name).join(", ");

  const statut = (c: CommandeLigne) => {
    const s = section(c);
    if (s === "a_recevoir") return <Chip fond="rgba(74,103,65,0.12)" couleur={VERT}>{c.email_sent_at ? "Envoyée" : bureau ? "Validée · à envoyer" : "À envoyer"}</Chip>;
    const couleur = p.couleurStatut[c.status] ?? GRIS;
    return <Chip fond={`${couleur}1f`} couleur={couleur}>{!bureau && c.status === "en_attente" ? "À valider" : p.libelleStatut[c.status] ?? c.status}</Chip>;
  };
  const actionLigne = (c: CommandeLigne) => {
    const s = section(c);
    if (s === "en_cours") return c.supplier_id ? <button type="button" style={PETIT} onClick={(e) => { e.stopPropagation(); p.onOuvrir(c); }}>Ouvrir</button> : null;
    if (s === "a_recevoir") return <button type="button" disabled={p.saving} style={{ ...PETIT, background: VERT, color: "#fff", borderColor: VERT, fontWeight: 700 }} onClick={(e) => { e.stopPropagation(); p.onPointer(c); }}>Pointer</button>;
    return <button type="button" style={PETIT} onClick={(e) => { e.stopPropagation(); p.onPdf(c); }}>PDF</button>;
  };
  const ligne = (c: CommandeLigne, enSection = false) => { const TD = enSection ? TD_SEC : TD_PLAT; return (
    <tr key={c.id} className={`cb-ligne${ouverte?.id === c.id ? " on" : ""}`} onClick={() => setOuverteId(c.id)} style={{ cursor: "pointer" }}>
      <td style={TD}>
        <span style={{ fontWeight: 600 }}>{c.supplier_name}</span>
        {c.facture_arrivee && <span style={{ marginLeft: 8 }}><Chip fond="rgba(183,121,31,0.12)" couleur="#b7791f">Facture arrivée, à pointer</Chip></span>}
      </td>
      <td style={TD}>{statut(c)}</td>
      <td style={{ ...TD, color: MUTED }}>{p.fmtDate(c.created_at)}</td>
      <td style={{ ...TD, color: MUTED }}>{c.nb_articles != null ? `${c.nb_articles} article${c.nb_articles > 1 ? "s" : ""}` : "—"}</td>
      {voirMontants && <td style={{ ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600, color: c.total_ht > 0 ? "#1a1a1a" : FAIBLE }}>{c.total_ht > 0 ? euros(c.total_ht) : "—"}</td>}
      <td style={{ ...TD, color: MUTED, fontSize: 12.5 }}>{section(c) === "a_recevoir" ? (c.email_sent_at ? "✓ envoyée par mail" : "à envoyer") : ""}</td>
      <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap" }}>{actionLigne(c)}</td>
    </tr>
  ); };
  /** Téléphone : fournisseur + statut · date · articles, total à droite, chevron */
  const ligneMobile = (c: CommandeLigne) => {
    const TD: CSSProperties = { padding: "10px 8px 10px 12px", borderBottom: "1px solid #f0ebe2", verticalAlign: "middle", fontSize: 13 };
    const s = section(c);
    return (
      <tr key={c.id} className={`cb-ligne${ouverte?.id === c.id ? " on" : ""}`} onClick={() => setOuverteId(c.id)} style={{ cursor: "pointer" }}>
        <td style={{ ...TD, padding: 0, width: 4, background: p.couleurFournisseur(c.supplier_name) }} />
        <td style={TD}>
          <div style={{ fontWeight: 600, lineHeight: 1.25 }}>{c.supplier_name}{c.facture_arrivee && <span style={{ marginLeft: 6 }}><Chip fond="rgba(183,121,31,0.12)" couleur="#b7791f">Facture arrivée</Chip></span>}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3, fontSize: 11.5, color: MUTED, minWidth: 0 }}>
            {statut(c)}
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {p.fmtDate(c.created_at)}{c.nb_articles != null ? ` · ${c.nb_articles} art.` : ""}{s === "a_recevoir" ? (c.email_sent_at ? " · envoyée" : " · à envoyer") : ""}
            </span>
          </div>
        </td>
        {voirMontants && <td style={{ ...TD, padding: "10px 4px 10px 0", textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontWeight: 700, color: c.total_ht > 0 ? "#1a1a1a" : FAIBLE }}>{c.total_ht > 0 ? euros(c.total_ht) : "—"}</td>}
        <td style={{ ...TD, padding: "10px 10px 10px 2px", width: 18, color: FAIBLE, fontSize: 18, textAlign: "right" }} aria-hidden>›</td>
      </tr>
    );
  };
  const tableau = (liste: CommandeLigne[], vide: string, enSection = false) => { const TH = enSection ? TH_SEC : TH_PLAT; const TD = enSection ? TD_SEC : TD_PLAT; if (!bureau) return (
    <TableauMobile sansCadre colonnes={voirMontants ? [{ libelle: "Fournisseur" }, { libelle: "Total HT", align: "right", largeur: 92 }, { largeur: 22 }] : [{ libelle: "Fournisseur" }, { largeur: 22 }]}>
      {liste.map(ligneMobile)}
      {liste.length === 0 && <tr><td style={{ padding: 0 }} colSpan={voirMontants ? 4 : 3}><EtatVide compact icone="commande" titre={vide.split(". ")[0].replace(/\.$/, "")} texte={vide.split(". ").slice(1).join(". ") || undefined} /></td></tr>}
    </TableauMobile>
  ); return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 760 }}>
        <thead><tr>
          <th style={TH}>Fournisseur</th><th style={TH}>Statut</th><th style={TH}>Créée</th><th style={TH}>Articles</th>
          {voirMontants && <th style={{ ...TH, textAlign: "right" }}>Total HT</th>}<th style={TH}>Envoi</th><th style={TH} />
        </tr></thead>
        <tbody>
          {liste.map((c) => ligne(c, enSection))}
          {liste.length === 0 && <tr><td style={{ ...TD, padding: 0 }} colSpan={voirMontants ? 7 : 6}><EtatVide compact icone="commande" titre={vide.split(". ")[0].replace(/\.$/, "")} texte={vide.split(". ").slice(1).join(". ") || undefined} /></td></tr>}
        </tbody>
      </table>
    </div>
  ); };
  const barre = (s: Section, titre: string, couleur: string, n: number) => {
    const fermee = sectionsFermees.has(s);
    return (
      <button className={`barre-categorie${fermee ? "" : " ouverte"}`} type="button" aria-expanded={!fermee}
        onClick={() => setSectionsFermees((prev) => { const next = new Set(prev); if (next.has(s)) next.delete(s); else next.add(s); return next; })}
        style={{ width: "100%", minHeight: 46, display: "flex", alignItems: "center", gap: 12, padding: "0 16px", border: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "#fff", borderRadius: fermee ? 14 : "14px 14px 0 0", background: `linear-gradient(90deg, ${couleur} 0%, ${couleur}cc 100%)` }}>
        <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em" }}>{titre}</span>
        <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, opacity: 0.7, marginLeft: -4, flex: 1 }}>{n}</span>
        <span style={{ fontSize: 12, opacity: 0.85, transform: fermee ? "none" : "rotate(180deg)", transition: "transform .15s" }}>▼</span>
      </button>
    );
  };
  const sections: { s: Section; titre: string; couleur: string; liste: CommandeLigne[]; vide: string }[] = [
    { s: "en_cours", titre: "Commandes en cours", couleur: BRUN, liste: enCours, vide: "Aucune commande en cours." },
    { s: "a_recevoir", titre: "Réceptions en attente", couleur: VERT, liste: aRecevoir, vide: "Rien à recevoir." },
    { s: "historique", titre: "Historique récent", couleur: GRIS, liste: recentes, vide: "Aucune commande reçue récemment." },
  ];

  // ── Volet ──
  const sectionOuverte = ouverte ? section(ouverte) : null;
  const etapes = ["Brouillon", "Validée", "Envoyée", "Reçue"];
  const etapeCourante = !ouverte ? -1 : ouverte.status === "recue" ? 3 : sectionOuverte === "a_recevoir" ? (ouverte.email_sent_at ? 2 : 1) : ouverte.status === "annulee" ? -1 : 0;
  const lignesOuverte = ouverte ? p.articles[ouverte.id] : undefined;
  const pied = ouverte && (
    <>
      {sectionOuverte === "en_cours" && (
        <button type="button" disabled={p.saving} onClick={() => p.onSupprimer(ouverte)} style={{ border: "none", background: "transparent", color: "#b4443a", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", padding: "8px 0" }}>Supprimer</button>
      )}
      <button type="button" onClick={() => p.onPdf(ouverte)} style={{ ...BTN, marginLeft: sectionOuverte === "en_cours" ? 0 : "auto" }}>Aperçu PDF</button>
      {sectionOuverte === "en_cours" && ouverte.status === "brouillon" && p.peutEnvoyer(ouverte.supplier_id) && (
        <button type="button" disabled={p.sendingEmail} onClick={() => p.onEnvoyer(ouverte)} style={{ ...BTN, opacity: p.sendingEmail ? 0.6 : 1 }}>{p.sendingEmail ? "Envoi…" : "Envoyer par mail"}</button>
      )}
      {sectionOuverte === "en_cours" && (
        <>
          {p.peutEnvoyer(ouverte.supplier_id) && <button type="button" disabled={p.saving} onClick={() => p.onValider(ouverte)} style={{ ...BTN, marginLeft: "auto", color: VERT, borderColor: VERT }}>Valider</button>}
          {ouverte.supplier_id && <button type="button" onClick={() => p.onOuvrir(ouverte)} style={{ ...BTN, background: "#1a1a1a", color: "#f2ede4", border: "none", fontWeight: 700 }}>Ouvrir la commande</button>}
        </>
      )}
      {sectionOuverte === "a_recevoir" && (
        <>
          {p.peutEnvoyer(ouverte.supplier_id) && <button type="button" disabled={p.saving} onClick={() => p.onModifier(ouverte)} style={BTN}>Modifier</button>}
          {p.peutEnvoyer(ouverte.supplier_id) && <button type="button" disabled={p.sendingEmail || p.saving} onClick={() => p.onRenvoyer(ouverte)} style={{ ...BTN, opacity: p.sendingEmail ? 0.6 : 1 }}>{p.sendingEmail ? "Envoi…" : ouverte.email_sent_at ? "Renvoyer" : "Envoyer"}</button>}
          <button type="button" disabled={p.saving} onClick={() => p.onPointer(ouverte)} style={{ ...BTN, background: VERT, color: "#fff", border: "none", fontWeight: 700 }}>Pointer la réception</button>
        </>
      )}
    </>
  );

  return (
    <div style={{ display: "grid", gap: bureau ? 18 : 12 }}>
      <style>{`.cb-ligne:hover td { background: #f7f3ec; } .cb-ligne.on td { background: rgba(212,119,90,0.08); }.cb-ligne:last-child td{border-bottom:0}`}</style>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
        <div>
          <h1 style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: bureau ? 28 : 22, textTransform: "uppercase", letterSpacing: ".02em", margin: 0, lineHeight: 1.05, color: "#1a1a1a" }}>Commandes</h1>
          {bureau && <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Brouillons, envois et réceptions, par fournisseur.</div>}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "100%" }}>
          <BoutonLitiges key={aRecevoir.length} bureau={bureau} />
          <a href="/commandes/personnel" style={{ ...BTN, display: "inline-flex", alignItems: "center", textDecoration: "none" }} title="La liste de courses des repas du personnel (Metro), partagée">{bureau ? "Repas du personnel" : "Personnel"}</a>
          <a href="/commandes/theoriques" style={{ ...BTN, display: "inline-flex", alignItems: "center", textDecoration: "none" }} title="Ce qu'il faudrait commander d'après le stock théorique">{bureau ? "Proposition de commande" : "Proposition"}</a>
          <button type="button" onClick={p.onCommander} style={{ ...BTN, background: p.accent, color: "#fff", border: "none", fontWeight: 700 }}>+ Commander</button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, 1fr)" : "repeat(2, 1fr)", gap: bureau ? 10 : 8 }}>
        <Tuile compacte={!bureau} icone="brouillon" libelle="Brouillons" valeur={nombre(brouillons.length)} couleur={brouillons.length ? BRUN : FAIBLE} sous={!bureau ? "" : brouillons.length ? noms(brouillons) : "aucun brouillon"} />
        <Tuile compacte={!bureau} icone="attente" libelle={bureau ? "En attente de validation" : "À valider"} valeur={nombre(enAttente.length)} couleur={enAttente.length ? "#2563EB" : FAIBLE} sous={!bureau ? "" : enAttente.length ? noms(enAttente) : "aucune commande d'équipier à valider"} />
        <Tuile compacte={!bureau} icone="camion" libelle="À recevoir" valeur={nombre(aRecevoir.length)} couleur={aRecevoir.length ? VERT : FAIBLE} sous={!bureau ? "" : aRecevoir.length ? aRecevoir.map((c) => (voirMontants ? `${c.supplier_name} ${euros(c.total_ht)}` : c.supplier_name)).join(" · ") : "rien en attente de livraison"} />
        <Tuile compacte={!bureau} icone="recu" libelle="Reçues ce mois" valeur={voirMontants ? euros(recuesMois.reduce((t, c) => t + c.total_ht, 0)) : nombre(recuesMois.length)} couleur={recuesMois.length ? "#16a34a" : FAIBLE} sous={!bureau ? "" : `${recuesMois.length} commande${recuesMois.length > 1 ? "s" : ""} depuis le 1er du mois`} />
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {fournisseurs.length > 1 && (
          <select value={choisi} onChange={(e) => setFournisseur(e.target.value)} aria-label="Filtrer par fournisseur"
            style={{ height: 36, borderRadius: 20, border: `1px solid ${choisi ? p.accent : BORD}`, background: choisi ? "#f5e9e2" : "#fff", padding: "0 12px", fontSize: 13, fontWeight: choisi ? 700 : 500, fontFamily: "inherit", color: "#1a1a1a", maxWidth: bureau ? 260 : "50%", minWidth: 0 }}>
            <option value="">Tous les fournisseurs</option>
            {fournisseurs.map(([f, n]) => <option key={f} value={f}>{f} · {n}</option>)}
          </select>
        )}
        {(bureau || fournisseurs.length <= 1) && <span style={{ color: MUTED, fontSize: 12.5 }}>{nombre(toutes.length)} commande{toutes.length > 1 ? "s" : ""}</span>}
        <span style={{ marginLeft: "auto", display: "inline-flex", background: "#ece4d4", borderRadius: 10, padding: 3, gap: 3 }}>
          {(["plat", "sections"] as const).map((v) => (
            <button key={v} type="button" onClick={() => ecrire(v)} aria-pressed={affichage === v} style={{
              border: "none", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
              background: affichage === v ? "#fff" : "transparent", color: affichage === v ? "#1a1a1a" : MUTED, boxShadow: affichage === v ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
            }}>{v === "plat" ? "Toutes" : "Par étape"}</button>
          ))}
        </span>
      </div>

      {affichage === "plat" ? (
        <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, overflow: "hidden" }}>
          {tableau(toutes, "Aucune commande. Cliquez sur « Commander » pour en créer une.")}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {sections.map(({ s, titre, couleur, liste, vide }) => (
            <div key={s}>
              {barre(s, titre, couleur, liste.length)}
              {!sectionsFermees.has(s) && (
                <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderTop: "none", borderRadius: "0 0 14px 14px", overflow: "hidden" }}>{tableau(liste, vide, true)}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {ouverte && (
        <VoletDroit
          titre={`${ouverte.supplier_name} · ${(sectionOuverte === "a_recevoir" ? "à recevoir" : (p.libelleStatut[ouverte.status] ?? ouverte.status)).toLowerCase()}`}
          sousTitre={`Créée le ${p.fmtDate(ouverte.created_at)}${ouverte.nb_articles != null ? ` · ${ouverte.nb_articles} article${ouverte.nb_articles > 1 ? "s" : ""}` : ""}${voirMontants && ouverte.total_ht > 0 ? ` · ${euros(ouverte.total_ht)} HT` : ""}`}
          onFermer={() => setOuverteId(null)}
          pied={pied}
        >
          <div style={{ display: "flex", marginBottom: 14 }}>
            {etapes.map((e, i) => (
              <span key={e} style={{ flex: 1, textAlign: "center", fontSize: 11, fontWeight: 700, padding: "6px 4px", borderTop: `3px solid ${i === etapeCourante ? p.accent : i < etapeCourante ? VERT : BORD}`, color: i === etapeCourante ? p.accent : i < etapeCourante ? VERT : FAIBLE }}>{e}</span>
            ))}
          </div>
          <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: MUTED, marginBottom: 8 }}>Articles</div>
          {!lignesOuverte || lignesOuverte === "loading" ? (
            <div style={{ fontSize: 12.5, color: "#999" }}>Chargement…</div>
          ) : lignesOuverte.length === 0 ? (
            <div style={{ fontSize: 12.5, color: "#999" }}>Aucun article. « Ouvrir la commande » pour en ajouter.</div>
          ) : (
            <div>
              {lignesOuverte.map((l) => (
                <div key={l.id} style={{ display: "grid", gridTemplateColumns: voirMontants ? "1fr 90px 90px" : "1fr 90px", gap: 8, alignItems: "center", padding: "7px 0", borderBottom: "1px solid #ece6db", fontSize: 13 }}>
                  <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.name}</span>
                  <span style={{ textAlign: "right", color: MUTED, fontVariantNumeric: "tabular-nums" }}>{l.quantite} {l.unite}</span>
                  {voirMontants && <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{l.total_ligne_ht != null ? euros(l.total_ligne_ht) : "—"}</span>}
                </div>
              ))}
              {voirMontants && <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, paddingTop: 10 }}>
                <span>Total HT</span><span>{ouverte.total_ht > 0 ? euros(ouverte.total_ht) : "—"}</span>
              </div>}
            </div>
          )}
          {sectionOuverte === "a_recevoir" && (
            <div style={{ fontSize: 12.5, color: MUTED, marginTop: 14 }}>{ouverte.email_sent_at ? `Envoyée par mail le ${p.fmtDate(ouverte.email_sent_at)}.` : "Validée, pas encore envoyée au fournisseur."}</div>
          )}
        </VoletDroit>
      )}
    </div>
  );
}
