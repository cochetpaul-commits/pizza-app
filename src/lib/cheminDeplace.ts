/** Nouveau nom d'un fichier déplacé pour couper son ancien lien : même dossier, suffixe au hasard avant l'extension. */
export function cheminDeplace(chemin: string, hasard: () => string = () => Math.random().toString(36).slice(2, 10)): string {
  const i = chemin.lastIndexOf("."), barre = chemin.lastIndexOf("/");
  const suffixe = hasard().replace(/[^a-z0-9]/gi, "").slice(0, 8) || "x";
  return i > barre ? `${chemin.slice(0, i)}-${suffixe}${chemin.slice(i)}` : `${chemin}-${suffixe}`;
}
