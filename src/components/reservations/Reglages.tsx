"use client";

import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import { ACCENT, ATTENTION, BORD, BTN, CHAMP, INTERTITRE, MAUVAIS, MUTED, TD, TH, filtre } from "@/components/ui/charte";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { fetchApi } from "@/lib/fetchApi";
import { useEtablissement } from "@/lib/EtablissementContext";
import { LIBELLE_POSITION_JARDIN, LIBELLE_TYPE_PLUIE, POSITIONS_JARDIN, TYPES_PLUIE, estJourMois, jourMoisEnClair, type TypePluie, ETATS_ZONE, LIBELLE_ETAT_ZONE, LIBELLE_ZONE, ZONES, type EtatZone, LIBELLE_OBLIGATOIRE, type Obligatoires, DUREES_DEFAUT, PAS_POSSIBLES, PLAFOND, TRANCHES, afficherTelephone, creneaux, dureeTexte, lireHeure, normaliserTelephone, type Capacites, type ReglageCreneau, type ExceptionResa, type Fermeture, type ReglagesResa, type ServiceResa } from "@/lib/reservations";

/**
 * Réglages du cahier de réservations (23/12/2026), managers et direction : horaires de chaque service, jours
 * d'ouverture, écart entre les créneaux, places par zone, limites qui déclenchent une alerte, exceptions par date
 * sur un service, fermetures exceptionnelles.
 * Le cahier prévient quand une réservation sort de ces règles, il ne la refuse pas.
 */
const SERVICES: ServiceResa[] = ["midi", "soir"];
/**
 * Le code à coller dans le site : le cadre, et quelques lignes qui lui donnent la hauteur que la page annonce
 * (message { reserverHauteur } envoyé par ReserverEnLigne), pour qu'il n'y ait qu'un seul défilement. Seuls les
 * messages venus de ce cadre sont écoutés. Si le site retire le script, le cadre garde 1400 px de haut.
 */
const codeIntegration = (adresse: string, slug: string): string => {
  const id = `reserver-${slug.replace(/[^a-z0-9]+/gi, "-")}`;
  return `<iframe id="${id}" src="${adresse}" title="Réserver une table" style="width:100%;max-width:560px;height:1400px;border:0;" loading="lazy"></iframe>
<script>window.addEventListener("message",function(e){var f=document.getElementById("${id}");if(f&&e.source===f.contentWindow&&e.data&&e.data.reserverHauteur>0){f.style.height=Math.ceil(e.data.reserverHauteur)+"px";}});</script>`;
};
const LIBELLE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
// Du lundi au dimanche à l'écran ; l'indice est celui du calendrier (0 = dimanche)
const JOURS: { indice: number; nom: string }[] = [
  { indice: 1, nom: "Lundi" }, { indice: 2, nom: "Mardi" }, { indice: 3, nom: "Mercredi" }, { indice: 4, nom: "Jeudi" },
  { indice: 5, nom: "Vendredi" }, { indice: 6, nom: "Samedi" }, { indice: 0, nom: "Dimanche" },
];
const ETIQUETTE: CSSProperties = { ...INTERTITRE, display: "block", marginBottom: 6 };
const AIDE: CSSProperties = { fontSize: 12.5, color: MUTED, lineHeight: 1.45, marginTop: 6 };
const nombre = (v: number | null) => (v == null ? "" : String(v));
/** Durées proposées pour une table : de 45 minutes à 4 heures, par quart d'heure */
const DUREES = Array.from({ length: 14 }, (_, i) => 45 + i * 15);
/** Un créneau en cours de saisie */
type SaisieCreneau = { enLigne: boolean; maxResa: string; maxCouverts: string; durees: (number | null)[] };
const CRENEAU_VIDE: SaisieCreneau = { enLigne: true, maxResa: "", maxCouverts: "", durees: DUREES_DEFAUT.map(() => null) };
const creneauEnSaisie = (c: ReglageCreneau): SaisieCreneau => ({ enLigne: c.enLigne, maxResa: nombre(c.maxResa), maxCouverts: nombre(c.maxCouverts), durees: c.durees });
const saisieDesCreneaux = (m: Record<string, ReglageCreneau>) => Object.fromEntries(Object.entries(m).map(([h, c]) => [h, creneauEnSaisie(c)]));
/** Une exception en cours de saisie : les champs chiffrés restent du texte tant qu'on tape */
type Saisie = { du: string; au: string; service: ServiceResa; ferme: boolean; debut: string; fin: string; max: string; motif: string };
const enSaisie = (e: ExceptionResa): Saisie => ({ du: e.du, au: e.au, service: e.service, ferme: e.ferme, debut: e.debut ?? "", fin: e.fin ?? "", max: nombre(e.maxParCreneau), motif: e.motif });

const NOMS_MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const deuxChiffres = (n: number) => String(n).padStart(2, "0");
/**
 * Un jour de l'année sans l'année (« MM-JJ ») : le jour puis le mois. Tant que l'un des deux manque, la valeur reste
 * incomplète (« 05- », « -12 ») et n'est pas enregistrable. Le 30 février n'est pas proposé.
 */
function JourMois({ libelle, valeur, changer }: { libelle: string; valeur: string; changer: (v: string) => void }) {
  const [mois = "", jour = ""] = valeur.split("-");
  const joursDuMois = mois ? new Date(Date.UTC(2024, Number(mois), 0)).getUTCDate() : 31;
  const poser = (m: string, j: string) => changer(m || j ? `${m}-${j && m && Number(j) > new Date(Date.UTC(2024, Number(m), 0)).getUTCDate() ? "" : j}` : "");
  const liste: CSSProperties = { ...CHAMP, width: "auto", padding: "0 10px" };
  return (
    <div style={{ display: "grid", gap: 4, fontSize: 13 }}>{libelle}
      <div style={{ display: "flex", gap: 6 }}>
        <select aria-label={`${libelle} : jour`} value={jour} onChange={(e) => poser(mois, e.target.value)} style={liste}>
          <option value="">Jour</option>
          {Array.from({ length: joursDuMois }, (_, i) => <option key={i} value={deuxChiffres(i + 1)}>{i + 1 === 1 ? "1er" : i + 1}</option>)}
        </select>
        <select aria-label={`${libelle} : mois`} value={mois} onChange={(e) => poser(e.target.value, jour)} style={liste}>
          <option value="">Mois</option>
          {NOMS_MOIS.map((nom, i) => <option key={nom} value={deuxChiffres(i + 1)}>{nom}</option>)}
        </select>
      </div>
    </div>
  );
}

export function Reglages({ reglages, capacites, fermer, enregistres, ouvrirPlans, section, lienSuivi = true }: {
  /** Faux : l'adresse publique de l'application n'est pas réglée, les e-mails partent sans lien et le rappel ne peut pas partir */
  lienSuivi?: boolean;
  /** « en-ligne » : le volet s'ouvre sur la réservation en ligne (Paramètres, ?reglage=en-ligne) */
  section?: "en-ligne";
  /** Ouvre l'atelier des plans de salle ; absent si les plans n'ont pas pu être lus */
  ouvrirPlans?: () => void;
  reglages: ReglagesResa;
  capacites: Capacites;
  fermer: () => void;
  enregistres: (r: ReglagesResa, c: Capacites) => void;
}) {
  const [horaires, setHoraires] = useState(reglages.horaires);
  const [ouverture, setOuverture] = useState(reglages.ouverture);
  const [pas, setPas] = useState(reglages.pas);
  const [maxParCreneau, setMaxParCreneau] = useState(nombre(reglages.maxParCreneau));
  const [groupeMax, setGroupeMax] = useState(nombre(reglages.groupeMax));
  const [salle, setSalle] = useState(nombre(capacites.salle));
  const [pergolas, setPergolas] = useState(nombre(capacites.pergolas));
  const [jardin, setJardin] = useState(nombre(capacites.jardin));
  const [exceptions, setExceptions] = useState<Saisie[]>(() => reglages.exceptions.map(enSaisie));
  const [fermetures, setFermetures] = useState<Fermeture[]>(reglages.fermetures);
  const [durees, setDurees] = useState(reglages.durees);
  const [positionJardin, setPositionJardin] = useState(reglages.jardin.position);
  // La saison du jardin : un jour et un mois de chaque côté, sans année. Vide tant que le restaurateur ne l'a pas saisie.
  const [saisonDu, setSaisonDu] = useState(reglages.jardin.saison?.du ?? "");
  const [saisonAu, setSaisonAu] = useState(reglages.jardin.saison?.au ?? "");
  const [pluieActive, setPluieActive] = useState(reglages.jardin.pluie.actif);
  const [typesPluie, setTypesPluie] = useState<TypePluie[]>(reglages.jardin.pluie.types);
  const [obligatoires, setObligatoires] = useState(reglages.obligatoires);
  const [maxParReservation, setMaxParReservation] = useState(nombre(reglages.maxParReservation));
  const [retard, setRetard] = useState(nombre(reglages.retardMinutes));
  const [zonesService, setZonesService] = useState(reglages.enLigne.zones);
  const [confirmationAuto, setConfirmationAuto] = useState(nombre(reglages.enLigne.confirmationAuto));
  const [avanceMax, setAvanceMax] = useState(String(reglages.enLigne.avanceMaxJours));
  const [delai, setDelai] = useState(String(reglages.enLigne.delaiMinutes));
  const [enLigneOuvert, setEnLigneOuvert] = useState(reglages.enLigne.ouvert);
  const [emails, setEmails] = useState(reglages.enLigne.emails);
  const [rappel, setRappel] = useState(reglages.enLigne.rappel === true);
  // Le téléphone du restaurant, écrit comme on le lit (« 02 99 … ») ; il est enregistré sous une seule écriture
  const [telRestaurant, setTelRestaurant] = useState(afficherTelephone(reglages.telephoneRestaurant));
  const [copie, setCopie] = useState<"adresse" | "code" | null>(null);
  const { current: etab } = useEtablissement();
  const blocEnLigne = useRef<HTMLElement | null>(null);
  useEffect(() => { if (section === "en-ligne") blocEnLigne.current?.scrollIntoView({ block: "start" }); }, [section]);
  // La page publique de cet établissement, à l'adresse où l'application est ouverte
  const adressePage = etab?.slug && typeof window !== "undefined" ? `${window.location.origin}/reserver?etab=${encodeURIComponent(etab.slug)}` : "";
  const codeIframe = adressePage ? codeIntegration(adressePage, etab?.slug ?? "") : "";
  const copier = (quoi: "adresse" | "code", texte: string) => { void navigator.clipboard?.writeText(texte).then(() => setCopie(quoi)).catch(() => setCopie(null)); };
  const changerZone = (sv: ServiceResa, z: (typeof ZONES)[number], e: EtatZone) => setZonesService((p) => ({ ...p, [sv]: { ...p[sv], [z]: e } }));
  const [parCreneau, setParCreneau] = useState<Record<ServiceResa, Record<string, SaisieCreneau>>>(() => ({ midi: saisieDesCreneaux(reglages.creneaux.midi), soir: saisieDesCreneaux(reglages.creneaux.soir) }));
  const [serviceVu, setServiceVu] = useState<ServiceResa>("soir");
  const changerCreneau = (s: ServiceResa, h: string, maj: Partial<SaisieCreneau>) => setParCreneau((p) => ({ ...p, [s]: { ...p[s], [h]: { ...(p[s][h] ?? CRENEAU_VIDE), ...maj } } }));
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const changerHeure = (s: ServiceResa, borne: "debut" | "fin", v: string) => setHoraires((h) => ({ ...h, [s]: { ...h[s], [borne]: v } }));
  const basculer = (indice: number, s: ServiceResa) => setOuverture((o) => o.map((j, i) => (i === indice ? { ...j, [s]: !j[s] } : j)));
  const changerFermeture = (i: number, champ: keyof Fermeture, v: string) => setFermetures((f) => f.map((x, k) => (k === i ? { ...x, [champ]: v, ...(champ === "du" && (!x.au || x.au < v) ? { au: v } : {}) } : x)));

  const changerException = (i: number, maj: Partial<Saisie>) => setExceptions((x) => x.map((e, k) => (k === i ? { ...e, ...maj, ...(maj.du && (!e.au || e.au < maj.du) ? { au: maj.du } : {}) } : e)));

  /** Ce qui ne tient pas debout est dit ici, avant l'envoi : le serveur, lui, remettrait la valeur de départ sans prévenir */
  const controler = (): string | null => {
    if (telRestaurant.trim() && !normaliserTelephone(telRestaurant)) return "Téléphone du restaurant : ce numéro n'est pas reconnu.";
    if (!/^\d+$/.test(avanceMax.trim()) || Number(avanceMax) < 1 || Number(avanceMax) > 365) return "Réservation en ligne : indiquez entre 1 et 365 jours à l'avance.";
    if (!/^\d+$/.test(delai.trim()) || Number(delai) > 1440) return "Réservation en ligne : indiquez le délai avant le service, en minutes.";
    if (confirmationAuto.trim() && (!/^\d+$/.test(confirmationAuto.trim()) || Number(confirmationAuto) < 1 || Number(confirmationAuto) > PLAFOND.groupeMax)) return `Réservation en ligne : le nombre de couverts confirmés d'office doit être entre 1 et ${PLAFOND.groupeMax} (vide pour toujours confirmer).`;
    for (const s of SERVICES) {
      const debut = lireHeure(horaires[s].debut), fin = lireHeure(horaires[s].fin);
      if (!debut || !fin) return `Les horaires du ${LIBELLE[s].toLowerCase()} ne sont pas complets.`;
      if (debut > fin) return `Le ${LIBELLE[s].toLowerCase()} finit avant de commencer.`;
      if (s === "midi" && fin >= "16:00") return "Le dernier créneau du midi doit être avant 16 h.";
      if (s === "soir" && debut < "16:00") return "Le premier créneau du soir doit être à partir de 16 h.";
    }
    const chiffres: [string, string, number, number][] = [
      ["Couverts par créneau", maxParCreneau, 1, PLAFOND.maxParCreneau], ["Seuil de groupe", groupeMax, 2, PLAFOND.groupeMax],
      ["Couverts par réservation", maxParReservation, 1, 200], ["Délai de retard", retard, 1, 180],
      ["Places en salle", salle, 1, PLAFOND.places], ["Places sous les pergolas", pergolas, 1, PLAFOND.places], ["Places au jardin", jardin, 1, PLAFOND.places],
    ];
    for (const [libelle, v, min, max] of chiffres) {
      if (v.trim() && (!/^\d+$/.test(v.trim()) || Number(v) < min || Number(v) > max)) return `${libelle} : un nombre entier entre ${min} et ${max}.`;
    }
    // Les places servent aussi au taux de remplissage des analyses : elles se changent, elles ne s'effacent pas d'ici
    if (capacites.salle != null && !salle.trim()) return "Indiquez le nombre de places en salle.";
    if (capacites.jardin != null && !jardin.trim()) return "Indiquez le nombre de places au jardin.";
    // Seulement les créneaux encore à l'écran : ce sont les seuls qui partent
    for (const s of SERVICES) for (const h of listeCreneaux(s)) {
      const c = parCreneau[s][h];
      if (!c) continue;
      for (const [libelle, v, max] of [["par réservation", c.maxResa, 200], ["au total", c.maxCouverts, PLAFOND.maxParCreneau]] as const) {
        if (v.trim() && (!/^\d+$/.test(v.trim()) || Number(v) < 1 || Number(v) > max)) return `Créneau de ${h} : couverts ${libelle} entre 1 et ${max}, ou vide.`;
      }
    }
    if (pergolas.trim() && !salle.trim()) return "Indiquez aussi les places en salle, sans celles des pergolas.";
    if (positionJardin === "saison" && !(estJourMois(saisonDu) && estJourMois(saisonAu))) return "Jardin selon la saison : indiquez le premier et le dernier jour de la saison.";
    // Jardin fermé : la case de la pluie et ses quatre temps ne sont pas à l'écran, on ne demande donc rien à cocher
    if (positionJardin !== "ferme" && pluieActive && typesPluie.length === 0) return "Jardin et pluie : cochez au moins un temps qui ferme le jardin.";
    for (const e of exceptions) {
      const nom = `L'exception du ${LIBELLE[e.service].toLowerCase()}${e.du ? ` du ${e.du.slice(8)}/${e.du.slice(5, 7)}` : ""}`;
      if (!e.du || !e.au) return "Une exception n'a pas ses deux dates.";
      if (e.au < e.du) return `${nom} finit avant de commencer.`;
      if (e.ferme) continue;
      if (!!e.debut !== !!e.fin) return `${nom} : indiquez le premier et le dernier créneau, ou aucun des deux.`;
      if (e.debut && e.fin) {
        if (e.debut > e.fin) return `${nom} : le dernier créneau est avant le premier.`;
        if (e.service === "midi" ? e.fin >= "16:00" : e.debut < "16:00") return `${nom} : le midi s'arrête avant 16 h, le soir commence à partir de 16 h.`;
      }
      if (e.max.trim() && (!/^\d+$/.test(e.max.trim()) || Number(e.max) < 1 || Number(e.max) > PLAFOND.maxParCreneau)) return `${nom} : couverts par créneau entre 1 et ${PLAFOND.maxParCreneau}.`;
    }
    for (const f of fermetures) {
      if (!f.du || !f.au) return "Une fermeture exceptionnelle n'a pas ses deux dates.";
      if (f.au < f.du) return "Une fermeture exceptionnelle finit avant de commencer.";
    }
    return null;
  };

  const enregistrer = async () => {
    const probleme = controler();
    if (probleme) { setErreur(probleme); return; }
    setEnvoi(true); setErreur(null);
    const corps = {
      reglages: { horaires, ouverture, pas, maxParCreneau: maxParCreneau.trim() ? Number(maxParCreneau) : null, groupeMax: groupeMax.trim() ? Number(groupeMax) : null, fermetures,
        obligatoires, durees,
        // Le téléphone ne part que s'il a été changé dans ce volet : un volet resté ouvert sur un autre poste ne remet pas l'ancien numéro
        ...((normaliserTelephone(telRestaurant) ?? "") !== reglages.telephoneRestaurant ? { telephoneRestaurant: telRestaurant.trim() } : {}),
        jardin: { position: positionJardin, saison: estJourMois(saisonDu) && estJourMois(saisonAu) ? { du: saisonDu, au: saisonAu } : null, pluie: { actif: pluieActive && typesPluie.length > 0, types: typesPluie } },
        enLigne: { zones: zonesService, confirmationAuto: confirmationAuto.trim() ? Number(confirmationAuto) : null, avanceMaxJours: Number(avanceMax), delaiMinutes: Number(delai),
          // L'ouverture au public, les e-mails et le rappel ne partent que s'ils ont été changés dans ce volet : un volet resté ouvert
          // sur un autre poste ne rouvre pas (et ne referme pas) la réservation en ligne en enregistrant autre chose
          ...(enLigneOuvert !== reglages.enLigne.ouvert ? { ouvert: enLigneOuvert } : {}), ...(emails !== reglages.enLigne.emails ? { emails } : {}), ...(rappel !== (reglages.enLigne.rappel === true) ? { rappel } : {}) }, maxParReservation: maxParReservation.trim() ? Number(maxParReservation) : null, retardMinutes: retard.trim() ? Number(retard) : null,
        // Seuls les créneaux encore proposés partent : changer les horaires ou l'écart ne laisse pas de réglage orphelin
        creneaux: Object.fromEntries(SERVICES.map((s) => [s, Object.fromEntries(listeCreneaux(s).filter((h) => parCreneau[s][h]).map((h) => {
          const c = parCreneau[s][h];
          return [h, { enLigne: c.enLigne, maxResa: c.maxResa.trim() ? Number(c.maxResa) : null, maxCouverts: c.maxCouverts.trim() ? Number(c.maxCouverts) : null, durees: c.durees }];
        }))])),
        exceptions: exceptions.map((e) => ({ du: e.du, au: e.au, service: e.service, ferme: e.ferme, debut: e.ferme ? null : e.debut || null, fin: e.ferme ? null : e.fin || null, maxParCreneau: !e.ferme && e.max.trim() ? Number(e.max) : null, motif: e.motif })) },
      capacites: { salle: salle.trim() ? Number(salle) : null, pergolas: pergolas.trim() ? Number(pergolas) : null, jardin: jardin.trim() ? Number(jardin) : null },
    };
    const res = await fetchApi("/api/reservations/reglages", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }).catch(() => null);
    setEnvoi(false);
    if (!res || !res.ok) {
      const j = res ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
      setErreur(j?.error ?? "Connexion perdue : les réglages ne sont pas enregistrés.");
      return;
    }
    const j = (await res.json()) as { reglages: ReglagesResa; capacites: Capacites };
    enregistres(j.reglages, j.capacites);
  };

  const court: CSSProperties = { ...CHAMP, width: 110 };
  /** Les créneaux que donnent les horaires et l'écart en cours de saisie */
  const listeCreneaux = (s: ServiceResa): string[] => {
    const debut = lireHeure(horaires[s].debut), fin = lireHeure(horaires[s].fin);
    if (!debut || !fin || debut > fin) return [];
    return creneaux(s, { ...reglages, horaires: { ...reglages.horaires, [s]: { debut, fin } }, pas });
  };
  const apercu = (s: ServiceResa) => {
    const liste = listeCreneaux(s);
    if (liste.length === 0) return "";
    return `${liste.length} créneau${liste.length > 1 ? "x" : ""}, de ${liste[0]} à ${liste[liste.length - 1]}`;
  };

  return (
    <VoletDroit titre="Réglages du cahier" sousTitre="Le cahier prévient quand une réservation sort de ces règles, il ne la refuse pas" onFermer={fermer} largeur={680}
      pied={(
        <>
          <span style={{ flex: 1 }} />
          <button type="button" style={BTN} onClick={fermer}>Fermer</button>
          <button type="button" style={{ ...BTN, background: ACCENT, border: `1px solid ${ACCENT}`, color: "#fff", opacity: envoi ? 0.6 : 1 }} disabled={envoi} onClick={enregistrer}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
        </>
      )}>
      {ouvrirPlans && (
        <section style={{ minWidth: 0, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", paddingBottom: 14, borderBottom: `1px solid ${BORD}` }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>Plans de salle</div>
            <div style={{ color: MUTED, fontSize: 12.5 }}>Créer les salles, choisir leur taille, poser et placer les tables rondes, carrées ou rectangles.</div>
          </div>
          <button type="button" style={BTN} onClick={ouvrirPlans}>Ouvrir l&apos;atelier</button>
        </section>
      )}
      <div style={{ display: "grid", gap: 22 }}>
        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Horaires de réservation</span>
          <div style={{ display: "grid", gap: 10 }}>
            {SERVICES.map((s) => (
              <div key={s} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <b style={{ width: 44, fontSize: 14 }}>{LIBELLE[s]}</b>
                <input type="time" value={horaires[s].debut} onChange={(e) => changerHeure(s, "debut", e.target.value)} style={court} aria-label={`Premier créneau du ${LIBELLE[s].toLowerCase()}`} />
                <span style={{ color: MUTED, fontSize: 13 }}>à</span>
                <input type="time" value={horaires[s].fin} onChange={(e) => changerHeure(s, "fin", e.target.value)} style={court} aria-label={`Dernier créneau du ${LIBELLE[s].toLowerCase()}`} />
                <span style={{ color: MUTED, fontSize: 12.5 }}>{apercu(s)}</span>
              </div>
            ))}
          </div>
          <div style={AIDE}>Premier et dernier créneau proposés à la réservation, pas les heures d&apos;ouverture de la porte.</div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Un créneau toutes les</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {PAS_POSSIBLES.map((p) => <button key={p} type="button" style={filtre(pas === p)} onClick={() => setPas(p)}>{p} min</button>)}
          </div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Jours d&apos;ouverture</span>
          <div style={{ border: `1px solid ${BORD}`, borderRadius: 14, overflow: "hidden" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr><th style={TH}>Jour</th>{SERVICES.map((s) => <th key={s} style={{ ...TH, textAlign: "center", width: 110 }}>{LIBELLE[s]}</th>)}</tr>
              </thead>
              <tbody>
                {JOURS.map(({ indice, nom }) => (
                  <tr key={indice}>
                    <td style={{ ...TD, fontWeight: 600 }}>{nom}</td>
                    {SERVICES.map((s) => {
                      const ouvert = ouverture[indice][s];
                      return (
                        <td key={s} style={{ ...TD, textAlign: "center" }}>
                          <button type="button" aria-pressed={ouvert} style={{ ...filtre(ouvert), minWidth: 78, color: ouvert ? "#1a1a1a" : MUTED }} onClick={() => basculer(indice, s)}>{ouvert ? "Ouvert" : "Fermé"}</button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Places</span>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>{pergolas.trim() ? "Salle" : "Salle, pergolas comprises"}
              <input inputMode="numeric" value={salle} onChange={(e) => setSalle(e.target.value)} style={court} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Pergolas
              <input inputMode="numeric" value={pergolas} onChange={(e) => setPergolas(e.target.value)} placeholder="Avec la salle" style={court} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Jardin
              <input inputMode="numeric" value={jardin} onChange={(e) => setJardin(e.target.value)} style={court} />
            </label>
          </div>
          <div style={AIDE}>
            {/^\d+$/.test(salle.trim()) && /^\d+$/.test(pergolas.trim()) ? `${Number(salle) + Number(pergolas)} places à l'abri, salle et pergolas ensemble. ` : "Pour compter les pergolas à part, indiquez leurs places et retirez-les de la salle. "}
            Les places à l&apos;abri et celles du jardin sont les mêmes que dans Objectifs : les changer ici change aussi le taux de remplissage des analyses.
          </div>

          <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Le jardin</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {POSITIONS_JARDIN.map((p) => (
                <button key={p} type="button" aria-pressed={positionJardin === p} style={filtre(positionJardin === p)} onClick={() => setPositionJardin(p)}>{LIBELLE_POSITION_JARDIN[p]}</button>
              ))}
            </div>
            {positionJardin === "saison" && (
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                <JourMois libelle="Ouvert à partir du" valeur={saisonDu} changer={setSaisonDu} />
                <JourMois libelle="Jusqu'au (compris)" valeur={saisonAu} changer={setSaisonAu} />
              </div>
            )}
            <div style={{ ...AIDE, marginTop: 0 }}>
              {positionJardin === "ouvert" && "Le jardin sert toute l'année : ses places comptent et ses tables sont proposées."}
              {positionJardin === "ferme" && "Le jardin ne sert pas : ses places ne comptent plus et ses tables ne sont proposées ni par le cahier ni sur le site."}
              {positionJardin === "saison" && (estJourMois(saisonDu) && estJourMois(saisonAu)
                ? `Chaque année, le jardin sert du ${jourMoisEnClair(saisonDu)} au ${jourMoisEnClair(saisonAu)}${saisonDu > saisonAu ? " de l'année suivante" : ""}. En dehors, ses places ne comptent plus et ses tables ne sont pas proposées.`
                : "Choisissez le premier et le dernier jour de la saison : le jardin ouvrira et fermera tout seul à ces dates, chaque année.")}
              {" "}Une réservation déjà placée au jardin un jour où il est fermé n&apos;est ni déplacée ni annulée : le cahier la signale.
            </div>
            {positionJardin !== "ferme" && (
              <>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
                  <input type="checkbox" checked={pluieActive} onChange={(e) => setPluieActive(e.target.checked)} />
                  Fermer le jardin quand la pluie est annoncée
                </label>
                {pluieActive && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <div style={{ fontSize: 13 }}>Le jardin ferme quand la prévision du service annonce :</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {TYPES_PLUIE.map((t) => {
                        const coche = typesPluie.includes(t);
                        return <button key={t} type="button" aria-pressed={coche} style={filtre(coche)} onClick={() => setTypesPluie((l) => (coche ? l.filter((x) => x !== t) : TYPES_PLUIE.filter((x) => x === t || l.includes(x))))}>{LIBELLE_TYPE_PLUIE[t]}</button>;
                      })}
                    </div>
                  </div>
                )}
                <div style={{ ...AIDE, marginTop: 0 }}>
                  {pluieActive
                    ? "Au départ les quatre sont cochés : la prévision enregistrée dit quel temps il fera (bruine, pluie, orage, neige), pas si la pluie sera faible ou forte. Décochez ce qui ne vous gêne pas. "
                    : "Éteint : la météo ne ferme jamais le jardin. "}
                  La prévision est prise une fois par jour, le matin, pour les cinq jours à venir, midi et soir séparément. Sans prévision (plus loin dans le temps, si elle manque, ou si elle a plus d&apos;un jour et demi), le jardin suit le réglage ci-dessus, et le haut du cahier écrit « Météo non lue ». Un jour de pluie annoncée, le haut du cahier le dit et propose « Ouvrir quand même ».
                </div>
              </>
            )}
          </div>
        </section>

        <section style={{ minWidth: 0 }}>
          <div style={INTERTITRE}>Zones par service</div>
          <div style={{ display: "grid", gap: 10, marginTop: 8 }}>
            {SERVICES.map((sv) => (
              <div key={sv} style={{ display: "grid", gap: 6 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{LIBELLE[sv]}</div>
                {ZONES.map((z) => (
                  <div key={z} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 13, width: 70 }}>{LIBELLE_ZONE[z]}</span>
                    {ETATS_ZONE.map((e) => (
                      <button key={e} type="button" style={filtre(zonesService[sv][z] === e)} onClick={() => changerZone(sv, z, e)}>{LIBELLE_ETAT_ZONE[e]}</button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div style={AIDE}>
            En ligne : proposée au client sur le site. À la main : placée par l&apos;équipe seulement. Fermée : jamais proposée sur ce service ; la fiche prévient si l&apos;équipe y place quand même une réservation.
          </div>
        </section>

        <section ref={blocEnLigne} style={{ minWidth: 0 }}>
          <div style={INTERTITRE}>Réservation en ligne</div>
          <div style={{ display: "grid", gap: 4, fontSize: 13, marginTop: 8 }}>Réservation en ligne ouverte au public
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" aria-pressed={enLigneOuvert} style={filtre(enLigneOuvert)} onClick={() => setEnLigneOuvert(true)}>Ouverte</button>
              <button type="button" style={filtre(!enLigneOuvert)} onClick={() => setEnLigneOuvert(false)}>Fermée</button>
            </div>
          </div>
          <div style={AIDE}>
            Ouverte : n&apos;importe qui peut réserver depuis la page du site, sans compte, selon les règles ci-dessous. La demande arrive dans le cahier, d&apos;origine « En ligne ».
            Fermée : la page dit seulement que la réservation en ligne n&apos;est pas encore ouverte. Le choix compte une fois les réglages enregistrés.
          </div>
          <div style={{ display: "grid", gap: 4, fontSize: 13, marginTop: 12 }}>Envoyer un e-mail de confirmation au client
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" aria-pressed={emails} style={filtre(emails)} onClick={() => setEmails(true)}>Oui</button>
              <button type="button" style={filtre(!emails)} onClick={() => setEmails(false)}>Non</button>
            </div>
          </div>
          <div style={AIDE}>
            Vaut pour le site et pour le cahier. Oui : un e-mail part à chaque réservation prise avec une adresse e-mail, sur le site comme dans le cahier,
            et quand vous confirmez une demande en attente. Rien ne part pour un client de passage, une date passée, une annulation faite par l&apos;équipe ou un changement de table ou d&apos;heure.
            Si le client annule depuis son lien, un e-mail le lui confirme.
            Dans la fiche, « E-mail de confirmation : Non » l&apos;évite pour une réservation. Le choix compte une fois les réglages enregistrés.
            {lienSuivi && " L'e-mail porte un lien : le client annule sa réservation d'un appui, sans téléphoner."}
          </div>
          <div style={{ display: "grid", gap: 4, fontSize: 13, marginTop: 12 }}>Rappel la veille avec demande de reconfirmation
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" aria-pressed={rappel} disabled={!lienSuivi && !rappel} style={{ ...filtre(rappel), ...(!lienSuivi && !rappel ? { opacity: 0.5, cursor: "default" } : {}) }} onClick={() => setRappel(true)}>Oui</button>
              <button type="button" aria-pressed={!rappel} style={filtre(!rappel)} onClick={() => setRappel(false)}>Non</button>
            </div>
          </div>
          <div style={AIDE}>
            Oui : la veille en fin de matinée, un e-mail part aux réservations confirmées du lendemain qui ont une adresse e-mail. La réservation passe
            « En attente de reconfirmation ». Le client confirme sa venue ou annule d&apos;un appui : elle passe alors « Reconfirmé » ou « Annulé », et la fiche le note.
            Un seul rappel part par réservation. Rien ne part pour un client de passage, ni pour une réservation prise après l&apos;envoi ou dans les douze heures qui le précèdent.
            Le rappel part même si l&apos;e-mail de confirmation est sur Non. Le choix compte une fois les réglages enregistrés.
          </div>
          {!lienSuivi && (
            <div style={{ ...AIDE, color: ATTENTION }}>
              L&apos;adresse publique de l&apos;application n&apos;est pas réglée : les e-mails partent sans lien d&apos;annulation et le rappel ne peut pas être activé.
            </div>
          )}
          <label style={{ display: "grid", gap: 4, fontSize: 13, marginTop: 12 }}>Téléphone du restaurant
            <input type="tel" inputMode="tel" autoComplete="off" value={telRestaurant} onChange={(e) => setTelRestaurant(e.target.value)} placeholder="Numéro du restaurant" maxLength={40} style={{ ...CHAMP, width: 200 }} />
          </label>
          <div style={AIDE}>
            Le numéro que vos clients appellent. Une fois saisi, la page de réservation du site, la page de suivi et les e-mails écrivent « appelez-nous au » suivi de ce numéro.
            Laissé vide, ils écrivent seulement « appelez-nous » ou l&apos;adresse e-mail de contact. Le numéro compte une fois les réglages enregistrés.
          </div>
          {adressePage && (
            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <div style={{ display: "grid", gap: 4, fontSize: 13 }}>Adresse de la page
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input readOnly value={adressePage} onFocus={(e) => e.target.select()} style={{ ...CHAMP, flex: 1 }} aria-label="Adresse de la page de réservation" />
                  <button type="button" style={BTN} onClick={() => copier("adresse", adressePage)}>{copie === "adresse" ? "Copié" : "Copier"}</button>
                </div>
              </div>
              <div style={{ display: "grid", gap: 4, fontSize: 13 }}>Code à coller dans le site
                <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                  <textarea readOnly value={codeIframe} onFocus={(e) => e.target.select()} style={{ ...CHAMP, flex: 1, height: 132, fontSize: 12.5, fontFamily: "ui-monospace, Menlo, monospace", resize: "vertical" }} aria-label="Code à coller dans le site" />
                  <button type="button" style={BTN} onClick={() => copier("code", codeIframe)}>{copie === "code" ? "Copié" : "Copier"}</button>
                </div>
              </div>
            </div>
          )}
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 14 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Confirmée d&apos;office jusqu&apos;à (couverts)
              <input inputMode="numeric" value={confirmationAuto} onChange={(e) => setConfirmationAuto(e.target.value)} placeholder="Toujours" style={court} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Au plus tôt (jours avant)
              <input inputMode="numeric" value={avanceMax} onChange={(e) => setAvanceMax(e.target.value)} style={court} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Au plus tard (minutes avant le service)
              <input inputMode="numeric" value={delai} onChange={(e) => setDelai(e.target.value)} style={court} />
            </label>
          </div>
          <div style={AIDE}>
            Ces règles sont celles de la page de réservation du site. Au-delà du nombre de couverts indiqué, une demande en ligne attend votre réponse dans le cahier.
          </div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Champs obligatoires</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" style={{ ...filtre(true), opacity: 0.6, cursor: "default" }} disabled>Nom</button>
            {(Object.keys(LIBELLE_OBLIGATOIRE) as (keyof Obligatoires)[]).map((c) => (
              <button key={c} type="button" style={filtre(obligatoires[c])} onClick={() => setObligatoires((o) => ({ ...o, [c]: !o[c] }))}>{LIBELLE_OBLIGATOIRE[c]}</button>
            ))}
          </div>
          <div style={AIDE}>Ce qui est coché doit être rempli pour enregistrer une réservation. Le nom l&apos;est toujours ; un client de passage n&apos;a rien à fournir.</div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Alertes</span>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Couverts au plus par créneau
              <input inputMode="numeric" value={maxParCreneau} onChange={(e) => setMaxParCreneau(e.target.value)} placeholder="Sans limite" style={{ ...court, width: 130 }} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Couverts au plus par réservation
              <input inputMode="numeric" value={maxParReservation} onChange={(e) => setMaxParReservation(e.target.value)} placeholder="Sans limite" style={{ ...court, width: 130 }} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Groupe à partir de plus de
              <input inputMode="numeric" value={groupeMax} onChange={(e) => setGroupeMax(e.target.value)} placeholder="Sans seuil" style={{ ...court, width: 130 }} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Client en retard après (minutes)
              <input inputMode="numeric" value={retard} onChange={(e) => setRetard(e.target.value)} placeholder="Jamais" style={{ ...court, width: 130 }} />
            </label>
          </div>
          <div style={AIDE}>La limite par créneau étale les arrivées pour la cuisine. Au-delà du seuil de groupe, la réservation est signalée à valider par un responsable. Passé le délai de retard, une réservation encore attendue clignote dans la liste du jour.</div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Durée d&apos;une table</span>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {TRANCHES.map((t, i) => (
              <label key={t.min} style={{ display: "grid", gap: 4, fontSize: 13 }}>{t.libelle} couverts
                <select value={durees[i]} onChange={(e) => setDurees((d) => d.map((x, k) => (k === i ? Number(e.target.value) : x)))} style={{ ...CHAMP, width: 110 }}>
                  {DUREES.map((m) => <option key={m} value={m}>{dureeTexte(m)}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div style={AIDE}>Le temps prévu à table selon la taille du groupe. Il sert à dire quand la table se libère ; un créneau peut avoir ses propres durées, ci-dessous.</div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Créneau par créneau</span>
          <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
            {SERVICES.map((s) => <button key={s} type="button" style={filtre(serviceVu === s)} onClick={() => setServiceVu(s)}>{LIBELLE[s]}</button>)}
          </div>
          <div style={{ border: `1px solid ${BORD}`, borderRadius: 14, overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 720 }}>
              <thead>
                <tr>
                  <th style={TH}>Créneau</th>
                  <th style={{ ...TH, textAlign: "center" }}>En ligne</th>
                  <th style={TH}>Par résa</th>
                  <th style={TH}>Au total</th>
                  {TRANCHES.map((t) => <th key={t.min} style={TH}>{t.libelle}</th>)}
                </tr>
              </thead>
              <tbody>
                {listeCreneaux(serviceVu).map((h) => {
                  const c = parCreneau[serviceVu][h] ?? CRENEAU_VIDE, serre: CSSProperties = { ...TD, padding: "6px 5px" };
                  return (
                    <tr key={h}>
                      <td style={{ ...serre, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{h}</td>
                      <td style={{ ...serre, textAlign: "center" }}>
                        <button type="button" aria-pressed={c.enLigne} aria-label={`Créneau de ${h} ouvert en ligne`} style={{ ...filtre(c.enLigne), padding: "4px 10px", color: c.enLigne ? "#1a1a1a" : MUTED }} onClick={() => changerCreneau(serviceVu, h, { enLigne: !c.enLigne })}>{c.enLigne ? "Oui" : "Non"}</button>
                      </td>
                      <td style={serre}><input inputMode="numeric" value={c.maxResa} placeholder={maxParReservation.trim() || "—"} onChange={(e) => changerCreneau(serviceVu, h, { maxResa: e.target.value })} style={{ ...CHAMP, width: 52, padding: "0 6px" }} aria-label={`Couverts au plus par réservation à ${h}`} /></td>
                      <td style={serre}><input inputMode="numeric" value={c.maxCouverts} placeholder={maxParCreneau.trim() || "—"} onChange={(e) => changerCreneau(serviceVu, h, { maxCouverts: e.target.value })} style={{ ...CHAMP, width: 52, padding: "0 6px" }} aria-label={`Couverts au plus au total à ${h}`} /></td>
                      {TRANCHES.map((t, i) => (
                        <td key={t.min} style={serre}>
                          <select value={c.durees[i] ?? ""} onChange={(e) => changerCreneau(serviceVu, h, { durees: c.durees.map((x, k) => (k === i ? (e.target.value ? Number(e.target.value) : null) : x)) })} style={{ ...CHAMP, width: 70, padding: "0 2px", color: c.durees[i] == null ? MUTED : "#1a1a1a" }} aria-label={`Durée pour ${t.libelle} couverts à ${h}`}>
                            <option value="">{dureeTexte(durees[i])}</option>
                            {DUREES.map((m) => <option key={m} value={m}>{dureeTexte(m)}</option>)}
                          </select>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div style={AIDE}>Ce qui est laissé vide ou en gris suit la règle du service. « En ligne : non » fermera le créneau au futur module de réservation du site ; l&apos;équipe peut toujours y prendre une réservation.</div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Exceptions sur un service</span>
          <div style={{ display: "grid", gap: 10 }}>
            {exceptions.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune exception prévue.</span>}
            {exceptions.map((e, i) => (
              <div key={i} style={{ display: "grid", gap: 8, background: "#f7f3ec", borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="date" value={e.du} onChange={(x) => changerException(i, { du: x.target.value })} style={{ ...CHAMP, width: 150 }} aria-label="Premier jour de l'exception" />
                  <span style={{ color: MUTED, fontSize: 13 }}>au</span>
                  <input type="date" value={e.au} min={e.du || undefined} onChange={(x) => changerException(i, { au: x.target.value })} style={{ ...CHAMP, width: 150 }} aria-label="Dernier jour de l'exception" />
                  <span style={{ flex: 1 }} />
                  <button type="button" style={{ ...BTN, border: "none", background: "transparent", color: MAUVAIS, padding: "6px 4px" }} onClick={() => setExceptions((x) => x.filter((_, k) => k !== i))}>Retirer</button>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {SERVICES.map((s) => <button key={s} type="button" style={filtre(e.service === s)} onClick={() => { if (e.service !== s) changerException(i, { service: s, debut: "", fin: "" }); }}>{LIBELLE[s]}</button>)}
                  <span style={{ width: 8 }} />
                  <button type="button" style={filtre(e.ferme)} onClick={() => changerException(i, { ferme: true })}>Fermé</button>
                  <button type="button" style={filtre(!e.ferme)} onClick={() => changerException(i, { ferme: false })}>Ouvert autrement</button>
                </div>
                {!e.ferme && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
                    <span style={{ color: MUTED }}>Créneaux de</span>
                    <input type="time" value={e.debut} onChange={(x) => changerException(i, { debut: x.target.value })} style={court} aria-label="Premier créneau ce jour-là" />
                    <span style={{ color: MUTED }}>à</span>
                    <input type="time" value={e.fin} onChange={(x) => changerException(i, { fin: x.target.value })} style={court} aria-label="Dernier créneau ce jour-là" />
                    <input inputMode="numeric" value={e.max} onChange={(x) => changerException(i, { max: x.target.value })} placeholder="Habituel" style={{ ...CHAMP, width: 96 }} aria-label="Couverts par créneau ce jour-là" />
                    <span style={{ color: MUTED }}>couverts par créneau</span>
                  </div>
                )}
                <input value={e.motif} onChange={(x) => changerException(i, { motif: x.target.value })} placeholder="Motif (réveillon, privatisation, jour férié…)" style={{ ...CHAMP, width: "100%" }} />
              </div>
            ))}
            <div><button type="button" style={BTN} onClick={() => setExceptions((x) => [...x, { du: "", au: "", service: "soir", ferme: false, debut: "", fin: "", max: "", motif: "" }])}>Ajouter une exception</button></div>
          </div>
          <div style={AIDE}>Pour un jour ou une période : un service fermé, ou ouvert avec d&apos;autres horaires ou une autre limite par créneau. Ce qui est laissé vide garde le réglage habituel. Une exception « ouvert » ouvre aussi un jour habituellement fermé. Si un créneau a sa propre limite de couverts, la plus stricte des deux s&apos;applique.</div>
        </section>

        <section style={{ minWidth: 0 }}>
          <span style={ETIQUETTE}>Fermetures exceptionnelles</span>
          <div style={{ display: "grid", gap: 8 }}>
            {fermetures.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune fermeture prévue.</span>}
            {fermetures.map((f, i) => (
              <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <input type="date" value={f.du} onChange={(e) => changerFermeture(i, "du", e.target.value)} style={{ ...CHAMP, width: 150 }} aria-label="Premier jour de fermeture" />
                <span style={{ color: MUTED, fontSize: 13 }}>au</span>
                <input type="date" value={f.au} min={f.du || undefined} onChange={(e) => changerFermeture(i, "au", e.target.value)} style={{ ...CHAMP, width: 150 }} aria-label="Dernier jour de fermeture" />
                <input value={f.motif} onChange={(e) => changerFermeture(i, "motif", e.target.value)} placeholder="Motif (congés, privatisation…)" style={{ ...CHAMP, flex: "1 1 140px", minWidth: 0 }} />
                <button type="button" style={{ ...BTN, border: "none", background: "transparent", color: MAUVAIS, padding: "6px 4px" }} onClick={() => setFermetures((x) => x.filter((_, k) => k !== i))}>Retirer</button>
              </div>
            ))}
            <div><button type="button" style={BTN} onClick={() => setFermetures((x) => [...x, { du: "", au: "", motif: "" }])}>Ajouter une fermeture</button></div>
          </div>
        </section>

        {erreur && <div style={{ borderRadius: 10, background: "#f7f3ec", boxShadow: `inset 6px 0 0 ${MAUVAIS}`, padding: "10px 14px 10px 18px", fontSize: 13 }}>{erreur}</div>}
      </div>
    </VoletDroit>
  );
}
