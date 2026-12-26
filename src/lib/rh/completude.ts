/**
 * Ce qui manque sur la fiche d'une personne, et ce que ce manque bloque dans les autres modules (26/12/2026).
 * Chaque règle décrit un comportement relevé dans le code du module cité (voir docs/domaines/11-employes.md) :
 * à tenir à jour quand ce module change.
 */
import { matriculeSilae } from "@/lib/planning/exportPaie";

export type FicheACompleter = {
  email?: string | null;
  auth_user_id?: string | null;
  matricule?: string | null;
  poste_id?: string | null;
  equipes_access?: string[] | null;
  date_entree?: string | null;
  /** faux : la personne est masquée du planning */
  affichage_planning?: boolean | null;
};
export type ContratACompleter = { type: string; date_fin?: string | null; heures_semaine?: number | null; mesure_temps?: string | null };

/** `bloquant` : un module se trompe ou laisse la personne de côté ; `a_completer` : une fonction manque à la personne */
export type NiveauManque = "bloquant" | "a_completer" | "info";
export type Manque = { cle: string; niveau: NiveauManque; titre: string; bloque: string; /** le cadre de la fiche où cela se corrige */ cadre: "contrat" | "travail" | "dossier" | "compte" | null };

const A_DUREE_LIMITEE = new Set(["CDD", "extra", "interim", "apprenti", "stagiaire"]);

/**
 * @param contrat le contrat actif, `null` s'il n'y en a pas, `undefined` s'il n'a pas été lu (rien n'est dit du contrat)
 * @param codeTablette `undefined` quand on ne sait pas (la liste de l'équipe ne le lit pas)
 */
export function manquesFiche(f: FicheACompleter, contrat: ContratACompleter | null | undefined, codeTablette?: boolean): Manque[] {
  const out: Manque[] = [];
  const masquee = f.affichage_planning === false;
  if (masquee) out.push({ cle: "masquee", niveau: "info", cadre: null, titre: "Masquée du planning", bloque: "La personne n'apparaît ni dans le planning, ni dans la paie, ni dans les soldes de congés, ni dans le suivi de la semaine." });

  if (contrat === null) {
    out.push({ cle: "contrat", niveau: masquee ? "a_completer" : "bloquant", cadre: "contrat", titre: "Pas de contrat actif", bloque: masquee
      ? "La personne ne compte pas dans la masse salariale ni dans les objectifs."
      : "Le planning et la paie comptent un CDI à 35 heures par défaut ; la personne ne compte pas dans la masse salariale et n'a aucune échéance (fin d'essai, fin de contrat)." });
  } else if (contrat) {
    if (contrat.mesure_temps !== "forfait_jour" && !(Number(contrat.heures_semaine) > 0))
      out.push({ cle: "heures", niveau: "bloquant", cadre: "contrat", titre: "Contrat sans heures par semaine", bloque: "Le compteur d'heures du planning et les heures supplémentaires de la paie sont faux." });
    if (A_DUREE_LIMITEE.has(contrat.type) && !contrat.date_fin)
      out.push({ cle: "fin_contrat", niveau: "a_completer", cadre: "contrat", titre: "Contrat à durée limitée sans date de fin", bloque: "La fin du contrat ne sera pas rappelée sur la page Équipe." });
  }

  if (!masquee) {
    if (!matriculeSilae(f.matricule))
      out.push({ cle: "matricule", niveau: "bloquant", cadre: "dossier", titre: f.matricule?.trim() ? "Le matricule n'est pas un numéro" : "Pas de matricule de paie", bloque: "La personne n'est pas dans le fichier SILAE : ses heures ne partent pas au cabinet." });
    const equipes = f.equipes_access ?? [];
    if (!f.poste_id && equipes.length === 0)
      out.push({ cle: "equipe", niveau: "bloquant", cadre: "travail", titre: "Ni métier ni équipe", bloque: "La personne est rangée « sans équipe » dans le planning et les pourboires, et les plafonds d'absents par équipe ne la voient pas." });
    else if (!f.poste_id)
      out.push({ cle: "metier", niveau: "a_completer", cadre: "travail", titre: "Pas de métier", bloque: "Les pourboires la rangent sans équipe ; le planning prend la première équipe de sa fiche." });
    else if (equipes.length === 0)
      out.push({ cle: "equipe_liste", niveau: "a_completer", cadre: "travail", titre: "Pas d'équipe enregistrée", bloque: "Les congés ne la rattachent à aucune équipe : les plafonds d'absents en même temps ne la comptent pas." });
    if (!f.date_entree)
      out.push({ cle: "entree", niveau: "a_completer", cadre: "travail", titre: "Pas de date d'entrée", bloque: "Sans reprise sur un bulletin, le solde de congés est compté comme si la personne était là depuis le début de la période ; la paie ne connaît pas son premier jour." });
  }

  if (!f.auth_user_id)
    out.push({ cle: "compte", niveau: "a_completer", cadre: "compte", titre: f.email?.trim() ? "Pas de compte de connexion" : "Ni compte ni e-mail", bloque: f.email?.trim()
      ? "La personne ne voit ni son planning ni ses congés et ne reçoit aucun avis. L'invitation reste à envoyer."
      : "La personne ne voit ni son planning ni ses congés et ne reçoit aucun avis. Il faut d'abord un e-mail pour l'inviter." });
  if (codeTablette === false && !masquee)
    out.push({ cle: "code", niveau: "a_completer", cadre: "compte", titre: "Pas de code tablette", bloque: "La personne ne peut ni pointer ni signer une action sur la tablette du restaurant." });

  const rang: Record<NiveauManque, number> = { bloquant: 0, a_completer: 1, info: 2 };
  return out.sort((a, b) => rang[a.niveau] - rang[b.niveau]);
}

/** Pour la liste de l'équipe : « 2 à corriger », ou rien */
export function resumeManques(m: Manque[]): { bloquants: number; aCompleter: number } {
  return { bloquants: m.filter((x) => x.niveau === "bloquant").length, aCompleter: m.filter((x) => x.niveau === "a_completer").length };
}

export type SaisieContrat = { type: string; date_debut: string; date_fin: string; date_fin_essai: string; heures_semaine: string; jours_semaine: string; mesure_temps: string; emploi: string; qualification: string; remuneration: string };

const nombre = (t: string) => Number(String(t).replace(",", ".").trim());

/** Les erreurs de saisie d'un contrat, en clair ; liste vide si tout est bon */
export function erreursContrat(s: SaisieContrat): string[] {
  const e: string[] = [];
  if (!s.date_debut) e.push("La date de début est obligatoire.");
  if (s.date_fin && s.date_debut && s.date_fin < s.date_debut) e.push("La date de fin est avant la date de début.");
  if (s.date_fin_essai && s.date_debut && s.date_fin_essai < s.date_debut) e.push("La fin de la période d'essai est avant la date de début.");
  const h = nombre(s.heures_semaine);
  if (s.mesure_temps !== "forfait_jour" && !(h > 0 && h <= 48)) e.push("Les heures par semaine doivent être comprises entre 1 et 48.");
  const j = nombre(s.jours_semaine);
  if (!(Number.isInteger(j) && j >= 1 && j <= 7)) e.push("Les jours par semaine doivent être compris entre 1 et 7.");
  if (s.remuneration.trim() !== "" && !(nombre(s.remuneration) >= 0)) e.push("Le salaire brut doit être un nombre.");
  return e;
}

/** Les valeurs à écrire dans `contrats` (le salaire à part : il n'est écrit que s'il a été saisi ou à la création) */
export function valeursContrat(s: SaisieContrat) {
  const forfait = s.mesure_temps === "forfait_jour";
  return {
    type: s.type, date_debut: s.date_debut, date_fin: s.date_fin || null, date_fin_essai: s.date_fin_essai || null,
    // Forfait jour : la colonne reste obligatoire dans la base, on garde 35 par convention quand rien n'est saisi
    heures_semaine: nombre(s.heures_semaine) > 0 ? nombre(s.heures_semaine) : forfait ? 35 : 0,
    jours_semaine: nombre(s.jours_semaine), mesure_temps: forfait ? "forfait_jour" : "heures",
    emploi: s.emploi.trim() || null, qualification: s.qualification.trim() || null,
  };
}
