/**
 * Menu flottant (25/12/2026) : où poser un petit menu ouvert depuis un bouton, sans qu'il sorte de l'écran.
 * Du calcul seulement (testé dans __tests__/menuFlottant.test.ts) ; l'écran est dans components/ui/MenuFlottant.tsx.
 */
/** Le bouton touché et la taille de l'écran, relevés au moment de l'ouverture (en pixels, dans la fenêtre) */
export type AncreMenu = { haut: number; bas: number; gauche: number; largeurEcran: number; hauteurEcran: number };
export type PlaceMenu = { top: number; left: number; width: number; maxHeight: number };

export const LARGEUR_MENU = 290;
/** Hauteur d'une ligne : la cible du doigt */
export const LIGNE_MENU = 44;
/** Ce que le menu ajoute autour de ses lignes : son titre, un trait de séparation, ses marges, l'écart avec les bords de l'écran */
export const TITRE_MENU = 34, SEPARATION_MENU = 9, MARGE_MENU = 6, BORD_ECRAN = 8;

/** La hauteur du menu pour ce nombre de lignes et de séparations, avant de le borner à l'écran */
export const hauteurMenu = (lignes: number, separations: number, titre: boolean): number =>
  lignes * LIGNE_MENU + separations * SEPARATION_MENU + (titre ? TITRE_MENU : 0) + 2 * MARGE_MENU + 2;

/** L'écart entre le bouton et le menu */
export const ECART_MENU = 4;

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
