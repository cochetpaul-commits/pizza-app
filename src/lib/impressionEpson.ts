import { fetchApi } from "@/lib/fetchApi";

/**
 * Impression sur l'imprimante à tickets Epson (TM-m30II) depuis l'iPad (01/12/2026). Un site web ne peut pas
 * parler directement à l'imprimante (Bluetooth interdit aux pages web sur iPad, réseau local bloqué depuis une
 * page https). On passe donc par l'appli gratuite d'Epson « TM Print Assistant », installée sur l'iPad et reliée
 * à l'imprimante : l'appli reçoit le PDF par un lien, l'imprime à la largeur du papier et coupe le ticket.
 */
const versBase64 = (octets: Uint8Array): string => {
  let binaire = "";
  for (let i = 0; i < octets.length; i += 0x8000) binaire += String.fromCharCode(...octets.subarray(i, i + 0x8000));
  return btoa(binaire);
};

/** Lien d'impression TM Print Assistant pour un PDF */
export function lienImpressionEpson(pdf: Uint8Array, retour: string): string {
  const p = [
    `success=${encodeURIComponent(retour)}`,
    "ver=1",
    "data-type=pdf",
    `data=${encodeURIComponent(versBase64(pdf))}`,
    "fit-to-width=yes",
    "cut=feed",
  ];
  return `tmprintassistant://tmprintassistant.epson.com/print?${p.join("&")}`;
}

/** Récupère le PDF d'une route de l'appli et l'envoie à l'imprimante à tickets */
export async function imprimerSurEpson(url: string): Promise<void> {
  const res = await fetchApi(url);
  if (!res.ok) {
    const d = await res.json().catch(() => null) as { error?: string } | null;
    throw new Error(d?.error ?? `Le ticket n'a pas pu être préparé (${res.status}).`);
  }
  const pdf = new Uint8Array(await res.arrayBuffer());
  // Retour sur une page sans connexion : l'écran de clôture, rouvert dans Safari par l'appli Epson, s'affichait sans
  // la session et l'on se croyait déconnecté (constaté le 01/12/2026)
  window.location.href = lienImpressionEpson(pdf, `${window.location.origin}/login/ticket-imprime`);
}
