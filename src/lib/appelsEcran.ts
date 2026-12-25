import { useSyncExternalStore } from "react";
import type { ReponseAppels } from "@/lib/reservationsAppels";

/**
 * Ce que le bandeau d'appel (AppShell) partage avec le cahier et la liste des appels : la téléphonie est-elle branchée,
 * combien d'appels restent à rappeler, et les bandeaux fermés sur cet appareil. Rien n'est gardé après la page fermée.
 */
type Etat = { etabId: string | null; reponse: ReponseAppels | null; fermes: ReadonlySet<string> };
let etat: Etat = { etabId: null, reponse: null, fermes: new Set() };
const VIDE = etat;
const ecouteurs = new Set<() => void>(), relectures = new Set<() => void>();
const poser = (e: Etat) => { etat = e; for (const f of ecouteurs) f(); };

export const poserAppels = (etabId: string | null, reponse: ReponseAppels | null) => poser({ ...etat, etabId, reponse });
/** Ferme le bandeau de cet appel sur cet appareil ; les autres écrans le gardent */
export const fermerAppel = (ids: readonly string[]) => poser({ ...etat, fermes: new Set([...etat.fermes, ...ids]) });
/** Relire maintenant : la téléphonie vient d'être branchée, ou un appel d'être réglé */
export const relireAppels = () => { for (const f of relectures) f(); };
export const surRelecture = (f: () => void) => { relectures.add(f); return () => { relectures.delete(f); }; };
export const useAppels = (): Etat => useSyncExternalStore((f) => { ecouteurs.add(f); return () => { ecouteurs.delete(f); }; }, () => etat, () => VIDE);
