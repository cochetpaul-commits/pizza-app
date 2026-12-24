"use client";

import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import { ATTENTION, BON, BORD, BTN, CHAMP, MAUVAIS, MUTED, OSWALD, SOMBRE, alpha, messageEtat as message } from "@/components/ui/charte";
import { EtatVide } from "@/components/ui/EtatVide";
import { AIDE, Bloc, CadreReglage, Ligne, Rangee, type EtatCadre } from "@/components/reservations/CadreReglage";
import { PiluleEtiquette } from "@/components/reservations/PiluleEtiquette";
import { fetchApi } from "@/lib/fetchApi";
import {
  BORNES_CATALOGUE, COULEUR_TEINTE, LIBELLE_TEINTE, TEINTES, brouillonDe, brouillonInchange, categorieDuBrouillon, avecFamille, categorieFixe, familleReservations, integrerSaisie, memeCategorie, nomReprisTropTot, reposerBrouillon, suivreRenommages, validerCatalogue,
  type BrouillonCategorie, type CatalogueEtiquettes, type CategorieEtiquettes, type EditionEtiquette, type FamilleEtiquettes,
} from "@/lib/reservationsEtiquettes";

/**
 * Le sous-menu « Étiquettes » des réglages du cahier (26/12/2026), managers et direction : le catalogue des étiquettes
 * du fichier clients. Un cadre par catégorie (nom, couleur prise dans la palette, « réservée aux managers et à la
 * direction », étiquettes), chacun avec son bouton « Enregistrer » ; monter, descendre, supprimer et créer une
 * catégorie s'enregistrent tout de suite. Tout passe par /api/reservations/etiquettes (le catalogue entier part à
 * chaque fois, avec sa version : un changement fait sur un autre poste entre-temps est refusé et la page relit).
 * Renommer une étiquette propose, une fois la catégorie enregistrée, de la renommer aussi sur les fiches qui la portent
 * (/api/reservations/etiquettes/renommer, par lots). Retirer une étiquette d'ici ne touche à aucune fiche : elle y
 * reste, rangée dans « Autres ».
 * Un seul enregistrement à la fois. Un brouillon commencé sur une catégorie changée depuis par un autre poste n'est pas
 * envoyé (il porte sa catégorie de départ, `base`). Un texte tapé sans « Renommer » ni « Ajouter » compte comme une saisie :
 * « Enregistrer » l'emporte aussi.
 * Deux familles, l'une sous l'autre sous leur propre titre (27/12/2026) : « Pour les clients » et « Pour les
 * réservations ». Elles partent ensemble (même clé, même version) et se règlent de la même façon ; un renommage suit sur
 * les fiches clients pour la première, sur les réservations pour la seconde. Un identifiant de catégorie ne sert qu'une
 * fois, familles comprises : les saisies en attente se rangent donc par identifiant.
 * Les saisies en attente sont gardées tant que l'onglet reste ouvert (changer de sous-menu ne les perd pas) ; fermer ou
 * recharger l'onglet avec une saisie en attente demande confirmation.
 */
type Lu = { catalogue: CatalogueEtiquettes; version: string | null; enregistre: boolean };
type Suite = { ancien: string; nouveau: string; etat: "question" | "cours" | "fait" | "laisse" | "erreur"; renommees: number; sautees: number; message?: string };
type LotRenomme = { renommees?: number; sautees?: number; apres?: string | null; fini?: boolean; error?: string };
type Reponse = { catalogue?: CatalogueEtiquettes; version?: string | null; enregistre?: boolean; modifiable?: boolean; error?: string; conflit?: boolean };

type Edition = EditionEtiquette & { categorie: string };
type Saisies = { brouillons: Record<string, BrouillonCategorie>; edition: Edition | null; ajouts: Record<string, string> };
/** Les saisies en attente par établissement, gardées le temps de l'onglet : changer de sous-menu ne les perd pas */
const gardees = new Map<string, Saisies>();

/** Ce qui change d'une famille à l'autre, en mots */
const FAMILLES: { cle: FamilleEtiquettes; titre: string; aide: string; porteur: string; porteurs: string; surPorteurs: string }[] = [
  { cle: "clients", titre: "Pour les clients", porteur: "fiche", porteurs: "fiches", surPorteurs: "sur les fiches clients",
    aide: "Ce qu'il est bon de savoir d'un client à chacune de ses venues : allergies, VIP, habitudes. Elles se posent sur sa fiche." },
  { cle: "reservations", titre: "Pour les réservations", porteur: "réservation", porteurs: "réservations", surPorteurs: "sur les réservations",
    aide: "Ce qui ne vaut que pour une réservation, comme le type d'événement. Elles se posent en prenant la réservation et se voient dans la liste du jour et sur le plan. Rien sur la santé ni sur la personne ici : cela va sur la fiche du client." },
];

const propre = (s: string) => s.replace(/\s+/g, " ").trim();
const nouvelId = () => `c-${Date.now().toString(36)}`;
const entetes = (etabId: string) => ({ "Content-Type": "application/json", "x-etablissement-id": etabId });
const DISCRET: CSSProperties = { ...BTN, padding: "5px 10px", fontSize: 12.5 };

export function ReglagesEtiquettes({ etabId }: { etabId: string }) {
  const [lu, setLu] = useState<Lu | null>(null);
  const [panne, setPanne] = useState<string | null>(null);
  const [tour, setTour] = useState(0);
  // Le dernier tour relu : tant qu'une relecture est en route, la version connue peut être périmée et rien ne s'enregistre
  const [tourLu, setTourLu] = useState(0);
  const enCours = useRef(false);
  const [brouillons, setBrouillons] = useState(() => gardees.get(etabId)?.brouillons ?? {});
  const [etats, setEtats] = useState<Record<string, EtatCadre | undefined>>({});
  const [suites, setSuites] = useState<Record<string, Suite[]>>({});
  // Une action sur la liste des catégories (monter, descendre, supprimer, créer) est en cours
  const [geste, setGeste] = useState(false);
  const [erreurListe, setErreurListe] = useState<string | null>(null);
  const [edition, setEdition] = useState<Edition | null>(() => gardees.get(etabId)?.edition ?? null);
  const [ajouts, setAjouts] = useState<Record<string, string>>(() => gardees.get(etabId)?.ajouts ?? {});
  const [nouvelles, setNouvelles] = useState<Record<FamilleEtiquettes, string>>({ clients: "", reservations: "" });

  useEffect(() => {
    let annule = false;
    (async () => {
      const res = await fetchApi("/api/reservations/etiquettes", { headers: entetes(etabId) }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as Reponse | null) : null;
      if (annule) return;
      setTourLu(tour);
      if (!res || !res.ok || !j?.catalogue) { setPanne(j?.error ?? "Connexion perdue : les étiquettes n'ont pas pu être lues."); return; }
      setPanne(null);
      setLu({ catalogue: j.catalogue, version: j.version ?? null, enregistre: j.enregistre === true });
    })();
    return () => { annule = true; };
  }, [etabId, tour]);

  /** La saisie en cours, ou la catégorie enregistrée si elle dit déjà la même chose (envoi abouti dont la réponse s'est perdue) */
  const brouillonEnCours = (c: CategorieEtiquettes) => { const b = brouillons[c.id]; return b && !brouillonInchange(c, b) ? b : brouillonDe(c); };
  /** Le brouillon d'une catégorie, textes tapés et pas encore validés compris (ou l'erreur : un nom en double) */
  const saisieDe = (c: CategorieEtiquettes) => integrerSaisie(brouillonEnCours(c), edition?.categorie === c.id ? edition : null, ajouts[c.id] ?? "");
  const estModifie = (c: CategorieEtiquettes) => { const s = saisieDe(c); return "erreur" in s || !brouillonInchange(c, s.brouillon); };
  const enAttente = !!lu && [...lu.catalogue.categories, ...familleReservations(lu.catalogue).categories].some(estModifie);
  useEffect(() => { gardees.set(etabId, { brouillons, edition, ajouts }); }, [etabId, brouillons, edition, ajouts]);
  useEffect(() => {
    if (!enAttente) return;
    const fermeture = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", fermeture);
    return () => window.removeEventListener("beforeunload", fermeture);
  }, [enAttente]);

  if (!lu) {
    return panne
      ? <EtatVide titre="Étiquettes non lues" texte={panne} action={<button type="button" style={BTN} onClick={() => setTour((t) => t + 1)}>Réessayer</button>} />
      : <div style={{ textAlign: "center", color: MUTED, fontSize: 13, padding: 40 }}>Chargement…</div>;
  }
  const { catalogue } = lu;
  const categoriesDe = (f: FamilleEtiquettes) => (f === "clients" ? catalogue : familleReservations(catalogue)).categories;
  // Un seul enregistrement à la fois : le catalogue part en entier avec sa version, deux envois se gêneraient
  const occupe = geste || tourLu !== tour || Object.values(etats).some((e) => e?.envoi);
  const poserEtat = (id: string, e: EtatCadre | undefined) => setEtats((p) => ({ ...p, [id]: e }));
  const poser = (c: CategorieEtiquettes, b: BrouillonCategorie) => {
    setBrouillons((p) => { const suite = { ...p }; if (brouillonInchange(c, b)) delete suite[c.id]; else suite[c.id] = b; return suite; });
    setEtats((p) => (p[c.id]?.envoi ? p : { ...p, [c.id]: undefined }));
  };
  const oublier = (id: string) => setBrouillons((p) => { const suite = { ...p }; delete suite[id]; return suite; });

  /** Envoie le catalogue entier ; rend le catalogue relu, ou l'erreur à montrer (après un conflit, la page relit) */
  const envoyer = async (voulu: CatalogueEtiquettes): Promise<{ catalogue: CatalogueEtiquettes } | { erreur: string; conflit: boolean }> => {
    const controle = validerCatalogue(voulu);
    if ("erreur" in controle) return { erreur: controle.erreur, conflit: false };
    enCours.current = true;
    const res = await fetchApi("/api/reservations/etiquettes", { method: "PUT", headers: entetes(etabId), body: JSON.stringify({ catalogue: controle.catalogue, version: lu.version }) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as Reponse | null) : null;
    enCours.current = false;
    if (!res || !res.ok || !j?.catalogue) {
      // Sans réponse sûre, la page relit ce qui est en base plutôt que de dire que rien n'est enregistré
      if (!res || res.status !== 400) setTour((t) => t + 1);
      return { erreur: j?.error ?? (res ? "Les étiquettes n'ont pas pu être enregistrées. Réessayez." : "Connexion perdue : l'enregistrement n'est pas confirmé. La page relit les étiquettes."), conflit: j?.conflit === true };
    }
    setLu({ catalogue: j.catalogue, version: j.version ?? null, enregistre: true });
    return { catalogue: j.catalogue };
  };

  const enregistrer = async (famille: FamilleEtiquettes, c: CategorieEtiquettes) => {
    if (occupe || enCours.current) return;
    const saisie = saisieDe(c);
    if ("erreur" in saisie) { poserEtat(c.id, { erreur: saisie.erreur }); return; }
    const b = saisie.brouillon;
    if (brouillonInchange(c, b)) return;
    // Commencé sur une catégorie qui n'est plus celle de la base : l'envoyer effacerait ce qu'un autre poste y a changé
    if (!memeCategorie(b.base, c)) {
      oublier(c.id);
      poserEtat(c.id, { erreur: "Cette catégorie a été changée sur un autre poste depuis le début de votre saisie. Le cadre montre ce qui est enregistré : refaites votre changement." });
      return;
    }
    const repris = nomReprisTropTot(b.etiquettes, Object.entries(suites).flatMap(([id, l]) => (categoriesDe(famille === "clients" ? "reservations" : "clients").some((x) => x.id === id) ? [] : l)));
    if (repris) { poserEtat(c.id, { erreur: repris }); return; }
    // Les textes tapés entrent dans le brouillon : si l'envoi échoue, ils y sont encore
    setBrouillons((p) => ({ ...p, [c.id]: b }));
    setEdition((e) => (e?.categorie === c.id ? null : e));
    setAjouts((p) => ({ ...p, [c.id]: "" }));
    poserEtat(c.id, { envoi: true });
    const issue = await envoyer(avecFamille(catalogue, famille, categoriesDe(famille).map((x) => (x.id === c.id ? categorieDuBrouillon(c.id, b) : x))));
    if ("erreur" in issue) {
      poserEtat(c.id, { erreur: issue.erreur });
      // Changé sur un autre poste : la saisie est abandonnée, le cadre montre ce qui est en base
      if (issue.conflit) oublier(c.id);
      return;
    }
    // Les étiquettes renommées : on propose de suivre sur les fiches (jamais d'office)
    const renommees = b.etiquettes.filter((e) => e.origine != null && propre(e.nom) !== e.origine)
      .map((e): Suite => ({ ancien: e.origine as string, nouveau: propre(e.nom), etat: "question", renommees: 0, sautees: 0 }));
    setSuites((p) => ({ ...p, [c.id]: suivreRenommages(p[c.id] ?? [], renommees) }));
    // Ce qui a été changé pendant l'envoi reste à l'écran, à enregistrer à son tour
    const enregistree = (famille === "clients" ? issue.catalogue : familleReservations(issue.catalogue)).categories.find((x) => x.id === c.id);
    setBrouillons((p) => {
      const reste = p[c.id], suite = { ...p };
      delete suite[c.id];
      if (reste && reste !== b && enregistree) { const repose = reposerBrouillon(reste, b, enregistree); if (!brouillonInchange(enregistree, repose)) suite[c.id] = repose; }
      return suite;
    });
    poserEtat(c.id, { ok: true });
  };

  /** Monter, descendre, supprimer, créer : la liste enregistrée est changée et envoyée tout de suite */
  const changerListe = async (famille: FamilleEtiquettes, categories: CategorieEtiquettes[], apres?: () => void) => {
    if (occupe || enCours.current) return;
    setGeste(true); setErreurListe(null);
    const issue = await envoyer(avecFamille(catalogue, famille, categories));
    setGeste(false);
    if ("erreur" in issue) { setErreurListe(issue.erreur); return; }
    apres?.();
  };
  const deplacer = (famille: FamilleEtiquettes, rang: number, pas: -1 | 1) => {
    const liste = [...categoriesDe(famille)], cible = rang + pas;
    if (cible < 0 || cible >= liste.length) return;
    [liste[rang], liste[cible]] = [liste[cible], liste[rang]];
    void changerListe(famille, liste);
  };
  const supprimer = (famille: FamilleEtiquettes, c: CategorieEtiquettes) => {
    const n = c.etiquettes.length;
    if (!window.confirm(`Supprimer la catégorie « ${c.nom} »${n > 0 ? ` et ses ${n} étiquette${n > 1 ? "s" : ""} du catalogue` : ""} ? Les ${famille === "clients" ? "fiches clients" : "réservations"} ne changent pas : les étiquettes qu'elles portent passent dans « Autres ».`)) return;
    void changerListe(famille, categoriesDe(famille).filter((x) => x.id !== c.id), () => oublier(c.id));
  };
  const creer = (famille: FamilleEtiquettes) => {
    const nom = propre(nouvelles[famille]);
    if (!nom) return;
    void changerListe(famille, [...categoriesDe(famille), { id: nouvelId(), nom, couleur: "gris", reservee: false, etiquettes: [] }], () => setNouvelles((p) => ({ ...p, [famille]: "" })));
  };

  /** Renomme l'étiquette sur les fiches (ou les réservations), lot après lot, jusqu'au bout */
  const suivreSurFiches = async (famille: FamilleEtiquettes, categorie: string, rang: number) => {
    const s = suites[categorie]?.[rang];
    if (!s || s.etat === "cours") return;
    const maj = (plus: Partial<Suite>) => setSuites((p) => ({ ...p, [categorie]: (p[categorie] ?? []).map((x, i) => (i === rang ? { ...x, ...plus } : x)) }));
    maj({ etat: "cours", renommees: 0, sautees: 0, message: undefined });
    let apres: string | null = null, renommees = 0, sautees = 0;
    // 500 lots au plus : bien au-delà du fichier entier, pour ne jamais tourner sans fin
    for (let lot = 0; lot < 500; lot++) {
      const res: Response | null = await fetchApi("/api/reservations/etiquettes/renommer", { method: "POST", headers: entetes(etabId), body: JSON.stringify({ ancien: s.ancien, nouveau: s.nouveau, apres, famille }) }).catch(() => null);
      const j: LotRenomme | null = res ? ((await res.json().catch(() => null)) as LotRenomme | null) : null;
      if (!res || !res.ok || !j) { maj({ etat: "erreur", renommees, sautees, message: j?.error ?? "Connexion perdue pendant le renommage. Relancez-le : celles déjà renommées ne changeront plus." }); return; }
      renommees += j.renommees ?? 0; sautees += j.sautees ?? 0; apres = j.apres ?? null;
      maj({ renommees, sautees });
      if (j.fini || !apres) { maj({ etat: "fait", renommees, sautees }); return; }
    }
    maj({ etat: "erreur", renommees, sautees, message: "Le renommage n'est pas allé au bout. Relancez-le." });
  };

  const large: CSSProperties = { ...CHAMP, width: "100%", maxWidth: 360 };
  return (
    <>
      {panne && (
        <div role="alert" style={{ ...message(MAUVAIS), display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <span style={{ flex: "1 1 200px", minWidth: 0 }}>Les étiquettes n&apos;ont pas pu être relues : la page montre celles qu&apos;elle avait lues avant.</span>
          <button type="button" style={BTN} onClick={() => setTour((t) => t + 1)}>Réessayer</button>
        </div>
      )}
      <div style={AIDE}>
        Les étiquettes sont rangées par catégorie et teintées à la couleur de leur catégorie. Il y en a deux familles : celles des clients, puis celles des réservations.
        Une catégorie « réservée » n&apos;est vue et posée que par les managers et la direction : un équipier ne voit ni la catégorie ni ses étiquettes.
        Les étiquettes déjà posées qui ne sont dans aucune catégorie se rangent dans « Autres », que seuls les managers et la direction voient.
      </div>
      {!lu.enregistre && (
        <div role="status" style={message(ATTENTION)}>
          Ce catalogue est une proposition de départ, d&apos;après les étiquettes de votre ancien outil : rien n&apos;est encore enregistré. Il le sera au premier changement que vous enregistrez ici.
        </div>
      )}
      {erreurListe && <div role="alert" style={message(MAUVAIS)}>{erreurListe}</div>}
      {FAMILLES.map((f) => {
        const famille = f.cle, liste = categoriesDe(famille), nouvelle = nouvelles[famille], fixe = (id: string) => famille === "clients" && categorieFixe(id);
        return (
      <section key={famille} aria-labelledby={`famille-${famille}`} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
      <div style={{ paddingTop: famille === "clients" ? 4 : 18 }}>
        <h3 id={`famille-${famille}`} style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 19, textTransform: "uppercase", letterSpacing: ".03em", color: SOMBRE, margin: 0 }}>{f.titre}</h3>
        <div style={{ ...AIDE, marginTop: 4 }}>{f.aide}</div>
      </div>
      {liste.length === 0 && <div style={{ ...AIDE, fontSize: 13 }}>Aucune catégorie. Créez-en une ci-dessous.</div>}

      {liste.map((c, rang) => {
        const b = brouillonEnCours(c), modifie = estModifie(c);
        const couleur = COULEUR_TEINTE[b.couleur];
        const ajout = ajouts[c.id] ?? "";
        const ajouter = () => {
          const s = integrerSaisie(b, null, ajout);
          if ("erreur" in s) { poserEtat(c.id, { erreur: s.erreur }); return; }
          poser(c, s.brouillon);
          setAjouts((p) => ({ ...p, [c.id]: "" }));
        };
        const validerEdition = () => {
          if (!edition) return;
          const s = integrerSaisie(b, edition, "");
          if ("erreur" in s) { poserEtat(c.id, { erreur: s.erreur }); return; }
          poser(c, s.brouillon);
          setEdition(null);
        };
        return (
          <CadreReglage key={c.id} id={`etiquettes-${c.id}`} titre={c.nom}
            sous={`${c.etiquettes.length} étiquette${c.etiquettes.length > 1 ? "s" : ""}${c.reservee ? " · réservée aux managers et à la direction" : " · ouverte à toute l'équipe"}`}
            modifie={modifie} etat={etats[c.id]} occupe={occupe} enregistrer={() => { void enregistrer(famille, c); }}
            annuler={() => { oublier(c.id); poserEtat(c.id, undefined); setEdition((e) => (e?.categorie === c.id ? null : e)); setAjouts((p) => ({ ...p, [c.id]: "" })); }}
            action={
              <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" style={DISCRET} disabled={occupe || rang === 0} aria-label={`Monter la catégorie ${c.nom}`} onClick={() => deplacer(famille, rang, -1)}>Monter</button>
                <button type="button" style={DISCRET} disabled={occupe || rang === liste.length - 1} aria-label={`Descendre la catégorie ${c.nom}`} onClick={() => deplacer(famille, rang, 1)}>Descendre</button>
                {!fixe(c.id) && <button type="button" style={{ ...DISCRET, color: MAUVAIS }} disabled={occupe} aria-label={`Supprimer la catégorie ${c.nom}`} onClick={() => supprimer(famille, c)}>Supprimer</button>}
              </span>
            }>
            <Ligne libelle="Nom de la catégorie" aide={fixe(c.id) ? "Cette catégorie sert aux propositions de clients : renommez-la ou changez ses étiquettes, elle ne se supprime pas." : undefined}>
              <input value={b.nom} maxLength={BORNES_CATALOGUE.nom} onChange={(e) => poser(c, { ...b, nom: e.target.value })} autoComplete="off" style={large} aria-label={`Nom de la catégorie ${c.nom}`} />
            </Ligne>
            <Ligne libelle="Couleur" aide="La couleur de toutes les étiquettes de la catégorie, partout où elles se montrent.">
              <Rangee gap={6}>
                {TEINTES.map((t) => {
                  const choisie = b.couleur === t, ton = COULEUR_TEINTE[t];
                  return (
                    <button key={t} type="button" aria-pressed={choisie} onClick={() => poser(c, { ...b, couleur: t })}
                      style={{ ...BTN, display: "inline-flex", alignItems: "center", gap: 6, borderColor: choisie ? ton : BORD, background: choisie ? alpha(ton, 0.12) : "#fff", fontWeight: choisie ? 700 : 500 }}>
                      <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 6, background: ton, flex: "none" }} />{LIBELLE_TEINTE[t]}
                    </button>
                  );
                })}
              </Rangee>
            </Ligne>
            <Ligne libelle="Qui la voit" aide="Cochée : seuls les managers et la direction voient cette catégorie et ses étiquettes, et peuvent les poser ou les retirer. Un équipier qui enregistre ne les efface pas.">
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
                <input type="checkbox" checked={b.reservee} onChange={(e) => poser(c, { ...b, reservee: e.target.checked })} />
                Réservée aux managers et à la direction
              </label>
            </Ligne>
            <Bloc>
              <div style={{ fontSize: 14, fontWeight: 600, color: SOMBRE }}>Étiquettes</div>
              {b.etiquettes.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune étiquette dans cette catégorie.</span>}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, minWidth: 0 }}>
                {b.etiquettes.map((e, i) => (edition && edition.categorie === c.id && edition.rang === i && edition.nom === e.nom ? (
                  <span key={i} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", flexBasis: "100%", background: "#f7f3ec", borderRadius: 10, padding: 8 }}>
                    <input autoFocus value={edition.texte} maxLength={BORNES_CATALOGUE.nom} autoComplete="off" aria-label={`Nouveau nom de l'étiquette ${e.nom}`} style={{ ...CHAMP, flex: "1 1 160px" }}
                      onChange={(x) => setEdition({ ...edition, texte: x.target.value })}
                      onKeyDown={(x) => { if (x.key === "Enter") { x.preventDefault(); validerEdition(); } if (x.key === "Escape") { x.stopPropagation(); setEdition(null); } }} />
                    <button type="button" style={BTN} disabled={!propre(edition.texte)} onClick={validerEdition}>Renommer</button>
                    <button type="button" style={{ ...BTN, color: MAUVAIS }} onClick={() => { poser(c, { ...b, etiquettes: b.etiquettes.filter((_, k) => k !== i) }); setEdition(null); }}>Retirer du catalogue</button>
                    <button type="button" style={{ ...BTN, border: "none", background: "transparent", color: MUTED }} onClick={() => setEdition(null)}>Fermer</button>
                  </span>
                ) : (
                  <PiluleEtiquette key={i} nom={e.nom} couleur={couleur} libelle={`Étiquette ${e.nom} : renommer ou retirer`} onClick={() => setEdition({ categorie: c.id, rang: i, nom: e.nom, texte: e.nom })} />
                )))}
              </div>
              <div style={{ display: "flex", gap: 6, minWidth: 0, maxWidth: 420 }}>
                <input value={ajout} maxLength={BORNES_CATALOGUE.nom} placeholder="Nouvelle étiquette" aria-label={`Nouvelle étiquette dans ${c.nom}`} autoComplete="off" style={{ ...CHAMP, flex: 1 }}
                  onChange={(e) => setAjouts((p) => ({ ...p, [c.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouter(); } }} />
                <button type="button" style={BTN} disabled={!propre(ajout)} onClick={ajouter}>Ajouter</button>
              </div>
              <div style={AIDE}>
                Touchez une étiquette pour la renommer ou la retirer. La retirer d&apos;ici ne change aucune {f.porteur} : sur les {f.porteurs} qui la portent, elle passe dans « Autres ».
                {` ${BORNES_CATALOGUE.etiquettes} étiquettes au plus par catégorie, de ${BORNES_CATALOGUE.nom} caractères au plus ; un même nom ne peut pas être dans deux catégories de cette famille.`}
              </div>
            </Bloc>
            {(suites[c.id] ?? []).filter((s) => s.etat !== "laisse").length > 0 && (
              <Bloc>
                {(suites[c.id] ?? []).map((s, i) => (s.etat === "laisse" ? null : (
                  <div key={i} role={s.etat === "erreur" ? "alert" : "status"} style={{ ...message(s.etat === "fait" ? BON : s.etat === "erreur" ? MAUVAIS : ATTENTION), display: "grid", gap: 8 }}>
                    {s.etat === "question" && (
                      <>
                        <span>« {s.ancien} » s&apos;appelle maintenant « {s.nouveau} » dans le catalogue. Les {famille === "clients" ? "fiches clients" : "réservations"} portent encore l&apos;ancien nom : sans renommage, elle y passe dans « Autres ».</span>
                        <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button type="button" style={{ ...BTN, background: SOMBRE, borderColor: SOMBRE, color: "#fff" }} onClick={() => { void suivreSurFiches(famille, c.id, i); }}>Renommer aussi {f.surPorteurs}</button>
                          <button type="button" style={BTN} onClick={() => setSuites((p) => ({ ...p, [c.id]: (p[c.id] ?? []).map((x, k) => (k === i ? { ...x, etat: "laisse" } : x)) }))}>Laisser les {f.porteurs} comme elles sont</button>
                        </span>
                      </>
                    )}
                    {s.etat === "cours" && <span>Renommage de « {s.ancien} » en « {s.nouveau} » {f.surPorteurs} : {s.renommees} {f.porteur}{s.renommees > 1 ? "s" : ""} faite{s.renommees > 1 ? "s" : ""}… Gardez cette page ouverte.</span>}
                    {s.etat === "fait" && (
                      <span>
                        « {s.ancien} » est devenue « {s.nouveau} » sur {s.renommees} {f.porteur}{s.renommees > 1 ? "s" : ""}.
                        {s.sautees > 0 && ` ${s.sautees} ${f.porteur}${s.sautees > 1 ? "s ont" : " a"} changé pendant le renommage et ${s.sautees > 1 ? "sont restées" : "est restée"} comme avant : relancez pour les reprendre.`}
                        {s.sautees > 0 && <button type="button" style={{ ...BTN, marginLeft: 8 }} onClick={() => { void suivreSurFiches(famille, c.id, i); }}>Relancer</button>}
                      </span>
                    )}
                    {s.etat === "erreur" && (
                      <>
                        <span>{s.message} {s.renommees > 0 ? `${s.renommees} ${f.porteur}${s.renommees > 1 ? "s" : ""} déjà renommée${s.renommees > 1 ? "s" : ""}.` : ""}</span>
                        <span><button type="button" style={BTN} onClick={() => { void suivreSurFiches(famille, c.id, i); }}>Relancer le renommage</button></span>
                      </>
                    )}
                  </div>
                )))}
              </Bloc>
            )}
          </CadreReglage>
        );
      })}

      <CadreReglage id={`etiquettes-nouvelle-${famille}`} titre={`Nouvelle catégorie ${famille === "clients" ? "pour les clients" : "pour les réservations"}`}
        sous={liste.length >= BORNES_CATALOGUE.categories ? `${BORNES_CATALOGUE.categories} catégories au plus : supprimez-en une pour en créer une autre.` : "Elle est créée tout de suite, vide et ouverte à toute l'équipe ; sa couleur et ses étiquettes se règlent ensuite dans son cadre."}>
        <Bloc>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", minWidth: 0 }}>
            <input value={nouvelle} maxLength={BORNES_CATALOGUE.nom} placeholder="Nom de la catégorie" aria-label={`Nom de la nouvelle catégorie ${f.titre.toLowerCase()}`} autoComplete="off" style={{ ...CHAMP, flex: "1 1 200px", maxWidth: 360 }}
              disabled={liste.length >= BORNES_CATALOGUE.categories} onChange={(e) => setNouvelles((p) => ({ ...p, [famille]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); creer(famille); } }} />
            <button type="button" style={BTN} disabled={occupe || !propre(nouvelle) || liste.length >= BORNES_CATALOGUE.categories} onClick={() => creer(famille)}>{geste ? "Enregistrement…" : "Créer la catégorie"}</button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={AIDE}>Aperçu des couleurs :</span>
            {TEINTES.map((t) => <PiluleEtiquette key={t} nom={LIBELLE_TEINTE[t]} couleur={COULEUR_TEINTE[t]} />)}
          </div>
        </Bloc>
      </CadreReglage>
      </section>
        );
      })}
    </>
  );
}
