"use client";

import { useState } from "react";
import Link from "next/link";
import {
  IconBook, IconTag, IconCalculator, IconChefHat, IconClipboard, IconShoppingBag, IconPackage, IconTruck, IconCalendarEvent, IconFileText, IconUsers, IconTrendingUp, IconSettings, IconBox,
} from "@/components/layout/Icons";
import { COULEUR_MIDI, COULEUR_SOIR } from "@/components/analyse/gabarit";
import { ACCENT, BON, BORD, BTN, CADRE, MAUVAIS, MUTED, OSWALD } from "@/components/ui/charte";

/** Accueil de la tablette, la partie affichage (05/11/2026) : cartes blanches à bord fin, la couleur seulement sur l'icône et le point de la section */
const ICONES: Record<string, (p: { size?: number; color?: string }) => React.ReactElement> = {
  book: IconBook, tag: IconTag, calculator: IconCalculator, chefHat: IconChefHat, clipboard: IconClipboard, shoppingBag: IconShoppingBag,
  package: IconPackage, truck: IconTruck, calendarEvent: IconCalendarEvent, fileText: IconFileText, users: IconUsers, trendingUp: IconTrendingUp, settings: IconSettings, box: IconBox,
};
const COULEURS: Record<string, string> = { Service: "#D4775A", Cuisine: "#4a6741", "Achats et stock": "#2563EB" };
export type MeteoTablette = { service: string; emoji: string | null; description: string | null; temp: number | null };
export type SectionTablette = { titre: string; pages: { href: string; label: string; icon?: string }[] };

/** Badgeuse (18/12/2026) : le service du jour de la personne identifiée, et le geste attendu */
export type PointageTablette = {
  action: "arrivee" | "depart" | null; message: string;
  shift: { debut: string; fin: string; arrivee: string | null; depart: string | null } | null;
  occupe: boolean; erreur: string | null; confirmation: string | null; onPointer: (commentaire?: string) => void;
  /** Arrivée en retard : un mot d'explication est demandé avant de pointer */
  commentaireRequis?: boolean;
};

export function CartePointage({ p }: { p: PointageTablette }) {
  const fait = p.shift && p.shift.arrivee && p.shift.depart;
  const [commentaire, setCommentaire] = useState("");
  const aCommenter = !!p.commentaireRequis && p.action === "arrivee";
  const manque = aCommenter && commentaire.trim().length < 3;
  const couleur = p.action === "depart" ? ACCENT : p.action === "arrivee" ? BON : fait ? BON : MUTED;
  return (
    <div role="group" aria-label="Pointage" style={{ ...CADRE, position: "relative", width: "100%", maxWidth: 460, boxSizing: "border-box", padding: "16px 18px 16px 22px", display: "grid", gap: 10, textAlign: "left" }}>
      {/* Liseré d'état : en élément, car la feuille globale remplace l'ombre des cadres blancs */}
      <span aria-hidden style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, background: couleur }} />
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: MUTED, fontWeight: 700 }}>Pointage</span>
        {p.shift && <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18, color: "#1a1a1a" }}>{p.shift.debut} – {p.shift.fin}</span>}
      </div>
      <div style={{ fontSize: 14, color: "#1a1a1a" }}>{p.message}</div>
      {p.confirmation && <div role="status" style={{ fontSize: 13, fontWeight: 700, color: BON }}>{p.confirmation}</div>}
      {p.erreur && <div role="alert" style={{ fontSize: 13, fontWeight: 700, color: MAUVAIS }}>{p.erreur}</div>}
      {aCommenter && (
        <label style={{ display: "grid", gap: 4, fontSize: 13, color: MUTED }}>Tu arrives après l&apos;heure prévue. Un mot pour ton responsable :
          <input type="text" aria-label="Explication du retard" value={commentaire} maxLength={200} onChange={(e) => setCommentaire(e.target.value)} placeholder="Bus en retard, rendez-vous médical…" style={{ height: 44, borderRadius: 10, border: `1px solid ${BORD}`, padding: "0 12px", fontSize: 15, fontFamily: "inherit", color: "#1a1a1a", width: "100%", boxSizing: "border-box" }} />
        </label>
      )}
      {p.action && (
        <button type="button" disabled={p.occupe || manque} onClick={() => p.onPointer(aCommenter ? commentaire.trim() : undefined)} style={{ ...BTN, justifyContent: "center", minHeight: 52, fontSize: 16, fontWeight: 700, background: couleur, borderColor: couleur, color: "#fff", opacity: p.occupe || manque ? 0.6 : 1, touchAction: "manipulation" }}>
          {p.occupe ? "Enregistrement…" : p.action === "arrivee" ? "J'arrive" : "Je pars"}
        </button>
      )}
    </div>
  );
}

export function AccueilTabletteVue({ prenom, etabNom, meteo, sections, bureau, pointage }: { prenom: string; etabNom: string; meteo: MeteoTablette[]; sections: SectionTablette[]; bureau: boolean; pointage?: PointageTablette | null }) {
  const date = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const largeur = bureau ? 172 : 150;
  return (
    <div style={{ maxWidth: 820, margin: "0 auto", padding: bureau ? "24px 28px 60px" : "16px 14px 60px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 24, justifyItems: "center", textAlign: "center" }}>
      <div style={{ display: "grid", gap: 4, justifyItems: "center" }}>
        <div style={{ fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: MUTED, fontWeight: 700 }}>{date}</div>
        <h1 style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: bureau ? 30 : 24, textTransform: "uppercase", margin: 0, color: "#1a1a1a", lineHeight: 1.05 }}>{prenom ? `Bonjour ${prenom}` : "Tablette"}</h1>
        <div style={{ color: MUTED, fontSize: 13 }}>{etabNom} · ce que tu fais ici est enregistré à ton nom.</div>
        {meteo.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8, marginTop: 8 }}>
            {meteo.map((m) => {
              const c = m.service === "midi" ? COULEUR_MIDI : COULEUR_SOIR;
              return (
                <span key={m.service} style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "#fff", border: `1px solid ${BORD}`, borderRadius: 20, padding: "6px 14px 6px 10px", fontSize: 13 }}>
                  <span style={{ fontSize: 18, lineHeight: 1 }}>{m.emoji ?? ""}</span>
                  <span style={{ fontWeight: 700, color: c }}>{m.service === "midi" ? "Midi" : "Soir"}</span>
                  <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 16 }}>{m.temp != null ? `${Math.round(m.temp)} °` : ""}</span>
                  <span style={{ color: MUTED }}>{m.description ?? ""}</span>
                </span>
              );
            })}
          </div>
        )}
      </div>
      {pointage && <CartePointage p={pointage} />}
      {sections.map((s) => {
        const c = COULEURS[s.titre] ?? "#1a1a1a";
        return (
          <div key={s.titre} style={{ display: "grid", gap: 10, justifyItems: "center", width: "100%" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: MUTED, fontWeight: 700 }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, background: c }} />{s.titre}
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 12 }}>
              {s.pages.map((p) => {
                const Icone = p.icon ? ICONES[p.icon] : null;
                return (
                  <Link key={p.href} href={p.href} style={{ width: largeur, background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, padding: "18px 12px 16px", display: "grid", justifyItems: "center", gap: 10, textDecoration: "none", color: "#1a1a1a", touchAction: "manipulation" }}>
                    <span style={{ width: 48, height: 48, borderRadius: 24, background: `${c}1f`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      {Icone && <Icone size={24} color={c} />}
                    </span>
                    <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", lineHeight: 1.15 }}>{p.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
