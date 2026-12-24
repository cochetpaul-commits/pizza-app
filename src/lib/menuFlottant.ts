/**
 * Menu flottant (25/12/2026) : où poser un petit menu ouvert depuis un bouton, sans qu'il sorte de l'écran.
 * Du calcul seulement (testé dans __tests__/menuFlottant.test.ts) ; l'écran est dans components/ui/MenuFlottant.tsx.
 */
/** Le bouton touché et la taille de l'écran, relevés au moment de l'ouverture (en pixels, dans la fenêtre) */
export type AncreMenu = { haut: number; bas: number; gauche: number; largeurEcran: number; hauteurEcran: number };
export type PlaceMenu = { top: number; left: number; width: number; maxHeight: number };

export const LARGEUR_MENU = 320;
/** Hauteur d'une ligne : la cible du doigt */
export const LIGNE_MENU = 44;
/** Ce que le menu ajoute autour de ses lignes : son titre, un trait de séparation, ses marges, l'écart avec les bords de l'écran */
export const TITRE_MENU = 34, SEPARATION_MENU = 9, MARGE_MENU = 6, BORD_ECRAN = 8;

/** Les tuiles (les états d'une réservation) : trois par rang, et l'en-tête du menu qui en porte */
export const TUILE_MENU = 62, ECART_TUILES = 6, TUILES_PAR_RANG = 3, TETE_MENU = 58;
export const hauteurTuiles = (n: number): number => (n > 0 ? Math.ceil(n / TUILES_PAR_RANG) * (TUILE_MENU + ECART_TUILES) + ECART_TUILES : 0);
/** Un petit écran ouvre le menu en tiroir, ancré en bas ; les autres, près du bouton */
export const enTiroir = (a: Pick<AncreMenu, "largeurEcran" | "hauteurEcran">): boolean => a.largeurEcran < 768 || a.hauteurEcran < 480;
/** Descendre le tiroir du doigt d'au moins cette distance le ferme */
export const GLISSE_FERME = 70;

/** La hauteur du menu pour ce nombre de lignes et de séparations, avant de le borner à l'écran */
export const hauteurMenu = (lignes: number, separations: number, titre: boolean): number =>
  lignes * LIGNE_MENU + separations * SEPARATION_MENU + (titre ? TITRE_MENU : 0) + 2 * MARGE_MENU + 2;

/** La hauteur, estimée, d'une phrase en tête du menu ou d'une raison sous une ligne : elle passe à la ligne au lieu d'être coupée */
export const hauteurPhrase = (texte: string, parLigne = 36, interligne = 19): number => Math.max(1, Math.ceil(texte.length / parLigne)) * interligne;
export const MARGE_PHRASE = 18;

/** L'écart entre le bouton et le menu */
export const ECART_MENU = 4;

/** Ce que le pop-up regarde : le haut et le bas de la ligne ou de la table, et l'endroit du pointeur (x) */
export type AncreBulle = { x: number; haut: number; bas: number; largeurEcran: number; hauteurEcran: number };
export type PointSouris = { x: number; y: number };
/** La souris n'a pas bougé entre ces deux relevés : c'est la page qui a glissé, ou une fenêtre qui s'est fermée, dessous. Au pixel près : le navigateur arrondit l'un et pas toujours l'autre. */
export const memePoint = (a: PointSouris | null, b: PointSouris): boolean => a !== null && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
/** `top` ou `bottom`, jamais les deux : posé au-dessus, il grandit vers le haut sans venir sur sa ligne */
export type PlaceBulle = { left: number; width: number; maxHeight: number; top?: number; bottom?: number };
export const LARGEUR_BULLE = 360, HAUTEUR_BULLE = 440, HAUTEUR_BULLE_MIN = 220, RECUL_BULLE = 16, ECART_BULLE = 6;
/**
 * La place du pop-up d'une réservation : sous sa ligne, sinon au-dessus, un peu à droite du pointeur (à gauche s'il n'y
 * tient pas) pour laisser voir les lignes que la souris descend. Jamais hors de l'écran, ni sur sa ligne, sauf si l'écran
 * est trop bas pour l'éviter. Sa hauteur est bornée à la place, il défile au-delà.
 */
export function placerBulle(a: AncreBulle): PlaceBulle {
  const width = Math.max(0, Math.min(LARGEUR_BULLE, a.largeurEcran - 2 * BORD_ECRAN));
  const maxLeft = a.largeurEcran - BORD_ECRAN - width, droite = a.x + RECUL_BULLE, gauche = a.x - RECUL_BULLE - width;
  const left = droite <= maxLeft ? Math.max(BORD_ECRAN, droite) : gauche >= BORD_ECRAN ? Math.min(gauche, maxLeft) : maxLeft;
  const dansEcran = (y: number) => Math.max(BORD_ECRAN, Math.min(y, a.hauteurEcran - BORD_ECRAN));
  const top = dansEcran(a.bas) + ECART_BULLE, bottom = a.hauteurEcran - dansEcran(a.haut) + ECART_BULLE;
  const dessous = a.hauteurEcran - BORD_ECRAN - top, dessus = a.hauteurEcran - BORD_ECRAN - bottom;
  if (dessous >= HAUTEUR_BULLE || (dessous >= dessus && dessous >= HAUTEUR_BULLE_MIN)) return { left, width, top, maxHeight: dessous };
  if (dessus >= HAUTEUR_BULLE_MIN) return { left, width, bottom, maxHeight: dessus };
  return { left, width, top: BORD_ECRAN, maxHeight: Math.max(0, a.hauteurEcran - 2 * BORD_ECRAN) };
}

/**
 * La place du menu : sous le bouton, aligné à sa gauche (ramené vers la gauche s'il sortait de l'écran), tant qu'il
 * y tient ; sinon du côté où il y a le plus de place, au-dessus ou au-dessous, borné à cette place (il défile).
 * Il ne recouvre JAMAIS le bouton : un second appui au même endroit ne tombe pas sur une de ses lignes.
 * Seule exception : un bouton qui ne laisse pas deux lignes de place d'un côté ni de l'autre (plus haut que l'écran) ;
 * le menu prend alors l'écran.
 */
export function placerMenu(ancre: AncreMenu, hauteur: number): PlaceMenu {
  const width = Math.max(0, Math.min(LARGEUR_MENU, ancre.largeurEcran - 2 * BORD_ECRAN));
  const left = Math.max(BORD_ECRAN, Math.min(ancre.gauche, ancre.largeurEcran - BORD_ECRAN - width));
  const basEcran = ancre.hauteurEcran - BORD_ECRAN;
  // Un bouton en partie hors de l'écran est ramené dedans avant de compter la place
  const dansEcran = (y: number) => Math.max(BORD_ECRAN, Math.min(y, basEcran));
  const haut = dansEcran(ancre.haut), bas = dansEcran(ancre.bas);
  const dessous = basEcran - (bas + ECART_MENU), dessus = haut - ECART_MENU - BORD_ECRAN;
  if (hauteur <= dessous || (dessous >= dessus && dessous >= 2 * LIGNE_MENU)) return { top: bas + ECART_MENU, left, width, maxHeight: Math.min(hauteur, dessous) };
  if (dessus >= 2 * LIGNE_MENU) {
    const maxHeight = Math.min(hauteur, dessus);
    return { top: haut - ECART_MENU - maxHeight, left, width, maxHeight };
  }
  const maxHeight = Math.max(0, Math.min(hauteur, ancre.hauteurEcran - 2 * BORD_ECRAN));
  return { top: Math.max(BORD_ECRAN, Math.min(bas + ECART_MENU, basEcran - maxHeight)), left, width, maxHeight };
}
