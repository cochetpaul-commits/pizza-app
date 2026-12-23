/**
 * Garde de sortie (24/12/2026) : une page qui a des changements non enregistrés pose ici une question
 * (« Quitter sans enregistrer ? »). Tout ce qui fait quitter la page sans passer par un lien — menu du compte,
 * notifications, recherche, changement d'établissement, déconnexion — demande `peutSortir()` avant de partir.
 * Une seule garde à la fois : celle de la page ouverte. Sans garde, on sort toujours.
 */
let garde: (() => boolean) | null = null;

/** La page pose sa question (rend vrai si l'on peut partir), ou la retire avec null */
export function poserGarde(question: (() => boolean) | null): void {
  garde = question;
}

/** Une page retient-elle la sortie en ce moment ? */
export function gardePosee(): boolean {
  return garde != null;
}

/**
 * À appeler avant de quitter la page : vrai s'il n'y a rien à perdre, ou si la personne accepte de le perdre.
 * Une fois la sortie acceptée, la garde est levée : la question n'est pas posée deux fois pour un même départ.
 */
export function peutSortir(): boolean {
  if (!garde) return true;
  if (!garde()) return false;
  garde = null;
  return true;
}
