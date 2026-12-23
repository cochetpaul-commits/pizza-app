"use client";

import { useRef, useState, type CSSProperties, type PointerEvent as EvenementPointeur } from "react";
import { BORD, CADRE, INTERTITRE, MUTED, OSWALD, SOMBRE, alpha, filtre } from "@/components/ui/charte";
import { couleurTexteSur } from "@/lib/styleCategories";
import { effectifs, pic } from "@/lib/planning/effectifs";
import { ajuster, bornesService, hhmmDe, plageFrise, type ModeGlisse } from "@/lib/planning/frise";

export type ServiceFrise = {
  id: string; heure_debut: string; heure_fin: string; pauses?: { debut: string; fin: string }[] | null;
  couleur: string; brouillon: boolean; valide: boolean; libelle: string;
};
export type GroupeFrise = { nom: string; couleur: string; personnes: { id: string; nom: string; modifiable: boolean; services: ServiceFrise[] }[] };

const PX_HEURE = 56, PX_MIN = PX_HEURE / 60, LARGEUR_NOM = 160, HAUTEUR = 36;
const NOM: CSSProperties = { position: "sticky", left: 0, zIndex: 2, width: LARGEUR_NOM, minWidth: LARGEUR_NOM, background: "#fff", borderRight: `1px solid ${BORD}`, padding: "0 10px 0 14px", fontSize: 12.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "flex", alignItems: "center" };
const POIGNEE: CSSProperties = { position: "absolute", top: 0, bottom: 0, width: 9, cursor: "ew-resize", touchAction: "none" };

type Glisse = { id: string; mode: ModeGlisse; x0: number; d0: number; f0: number; d: number; f: number; bouge: boolean };

/**
 * Vue Jour en frise horaire : une ligne par personne, les services posés sur l'axe des heures.
 * On déplace un service en le faisant glisser, on l'étire par ses bords (quart d'heure par quart d'heure).
 * Un toucher sans glisser ouvre le service. Un service validé ne bouge pas.
 */
export function FriseJour({ titre, groupes, choixJour, occupe, onChanger, onOuvrir }: {
  titre: string;
  groupes: GroupeFrise[];
  choixJour?: { cle: string; libelle: string; actif: boolean; onChoisir: () => void }[];
  occupe?: boolean;
  onChanger: (id: string, debut: string, fin: string, mode: ModeGlisse) => void;
  onOuvrir: (id: string) => void;
}) {
  const [glisse, setGlisse] = useState<Glisse | null>(null);
  const ref = useRef<Glisse | null>(null);
  const tous = groupes.flatMap((g) => g.personnes);
  const services = tous.flatMap((p) => p.services);
  const plage = plageFrise(services);
  const heures = Array.from({ length: (plage.fin - plage.debut) / 60 }, (_, i) => plage.debut + i * 60);
  const demis = heures.flatMap((h) => [h, h + 30]);
  const largeur = (plage.fin - plage.debut) * PX_MIN;
  // Pendant un glissé, les effectifs suivent le service en cours de déplacement
  const enCours = (s: ServiceFrise) => (glisse && glisse.id === s.id ? { ...s, heure_debut: hhmmDe(glisse.d), heure_fin: hhmmDe(glisse.f), pauses: [] } : s);
  const compte = (personnes: GroupeFrise["personnes"]) => effectifs(personnes.map((p) => p.services.map(enCours)), demis);
  const total = compte(tous), max = Math.max(1, ...total), sommet = pic(total, demis);

  const debuter = (e: EvenementPointeur<HTMLElement>, s: ServiceFrise, mode: ModeGlisse) => {
    if (occupe || e.button > 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { d, f } = bornesService(s);
    const g: Glisse = { id: s.id, mode, x0: e.clientX, d0: d, f0: f, d, f, bouge: false };
    ref.current = g; setGlisse(g);
  };
  const bouger = (e: EvenementPointeur<HTMLElement>) => {
    const g = ref.current; if (!g) return;
    const dx = e.clientX - g.x0;
    const n = ajuster(g.d0, g.f0, g.mode, dx / PX_MIN, plage);
    const suivant = { ...g, ...n, bouge: g.bouge || Math.abs(dx) > 4 };
    ref.current = suivant; setGlisse(suivant);
  };
  const finir = (annule: boolean) => {
    const g = ref.current; ref.current = null; setGlisse(null);
    if (!g || annule) return;
    if (!g.bouge) onOuvrir(g.id);
    else if (g.d !== g.d0 || g.f !== g.f0) onChanger(g.id, hhmmDe(g.d), hhmmDe(g.f), g.mode);
  };

  const fond: CSSProperties = { position: "relative", width: largeur, minWidth: largeur, backgroundImage: `repeating-linear-gradient(to right, ${BORD} 0 1px, transparent 1px ${PX_HEURE}px)` };
  const ligneCompte = (nom: string, c: number[], couleur: string, fort: boolean) => (
    <div key={`c-${nom}`} style={{ display: "flex", height: 26, borderBottom: `1px solid ${BORD}` }}>
      <div style={{ ...NOM, fontWeight: 700, color: SOMBRE }}><span aria-hidden style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: couleur, marginRight: 7, flexShrink: 0 }} />{nom}</div>
      <div style={{ ...fond, display: "flex" }}>
        {c.map((n, i) => <div key={i} style={{ width: PX_HEURE / 2, textAlign: "center", lineHeight: "26px", fontSize: 12, fontWeight: fort ? 700 : 600, color: n ? SOMBRE : "transparent", background: n ? alpha(couleur, 0.1 + 0.3 * (n / max)) : "transparent" }}>{n}</div>)}
      </div>
    </div>
  );

  return (
    <section aria-label="Journée en frise horaire" style={{ ...CADRE, padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "12px 14px 10px" }}>
        <div style={{ minWidth: 0, flex: "1 1 220px" }}>
          <div style={INTERTITRE}>Journée, heure par heure</div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>{titre}{sommet ? ` · au plus ${sommet.effectif} personne${sommet.effectif > 1 ? "s" : ""}, à ${sommet.heure}` : ""}</div>
        </div>
        <div style={{ fontSize: 12, color: MUTED }}>Glisser un service pour le déplacer, tirer un bord pour l&apos;allonger.</div>
      </div>
      {choixJour && (
        <div role="group" aria-label="Jour affiché" style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "0 14px 10px" }}>
          {choixJour.map((j) => <button key={j.cle} type="button" style={filtre(j.actif)} aria-pressed={j.actif} onClick={j.onChoisir}>{j.libelle}</button>)}
        </div>
      )}
      <div style={{ overflowX: "auto", borderTop: `1px solid ${BORD}` }}>
        <div style={{ width: LARGEUR_NOM + largeur, minWidth: "100%" }}>
          <div style={{ display: "flex", height: 24, background: "#faf7f1", borderBottom: `1px solid ${BORD}` }}>
            <div style={{ ...NOM, background: "#faf7f1" }} />
            <div style={{ ...fond, display: "flex" }}>
              {heures.map((h) => <div key={h} style={{ width: PX_HEURE, paddingLeft: 4, lineHeight: "24px", fontFamily: OSWALD, fontWeight: 700, fontSize: 11, color: MUTED }}>{Math.floor((h % 1440) / 60)} h</div>)}
            </div>
          </div>
          {ligneCompte("Tous", total, SOMBRE, true)}
          {groupes.filter((g) => g.personnes.length > 0).map((g) => [
            groupes.length > 1 ? ligneCompte(g.nom, compte(g.personnes), g.couleur, false) : null,
            ...g.personnes.map((p) => (
              <div key={`p-${g.nom}-${p.id}`} style={{ display: "flex", height: HAUTEUR, borderBottom: `1px solid ${BORD}` }}>
                <div style={{ ...NOM, color: p.services.length ? SOMBRE : MUTED }}>{p.nom}</div>
                <div style={fond}>
                  {p.services.map((s) => {
                    const g0 = glisse && glisse.id === s.id ? glisse : null;
                    const { d, f } = g0 ?? bornesService(s);
                    const mobile = p.modifiable && !s.valide;
                    const texte = couleurTexteSur(s.couleur);
                    return (
                      <div key={s.id} role="button" tabIndex={0} aria-label={`${p.nom}, ${hhmmDe(d)} à ${hhmmDe(f)}${s.libelle ? `, ${s.libelle}` : ""}`}
                        title={mobile ? undefined : s.valide ? "Service validé : il ne se déplace plus" : "Lecture seule"}
                        onKeyDown={(e) => { if (e.key === "Enter") onOuvrir(s.id); }}
                        onPointerDown={mobile ? (e) => debuter(e, s, "deplacer") : undefined} onPointerMove={bouger} onPointerUp={() => finir(false)} onPointerCancel={() => finir(true)}
                        onClick={mobile ? undefined : () => onOuvrir(s.id)}
                        style={{ position: "absolute", top: 4, height: HAUTEUR - 9, left: (d - plage.debut) * PX_MIN, width: Math.max(18, (f - d) * PX_MIN - 1), borderRadius: 3, background: s.brouillon ? alpha(s.couleur, 0.55) : s.couleur, color: texte, boxShadow: `inset 4px 0 0 ${s.valide ? SOMBRE : "rgba(0,0,0,.28)"}${g0 ? ", 0 4px 12px rgba(0,0,0,.25)" : ""}`, outline: s.brouillon ? `1px dashed ${alpha(SOMBRE, 0.45)}` : "none", outlineOffset: -1, cursor: mobile ? (g0 ? "grabbing" : "grab") : "pointer", touchAction: mobile ? "none" : undefined, userSelect: "none", zIndex: g0 ? 3 : 1, overflow: "hidden", whiteSpace: "nowrap", fontSize: 11.5, fontWeight: 700, lineHeight: `${HAUTEUR - 9}px`, padding: "0 10px" }}>
                        {hhmmDe(d)} – {hhmmDe(f)}{s.libelle ? <span style={{ fontWeight: 500, opacity: 0.9 }}> · {s.libelle}</span> : null}
                        {mobile && <span aria-hidden onPointerDown={(e) => debuter(e, s, "debut")} onPointerMove={bouger} onPointerUp={() => finir(false)} onPointerCancel={() => finir(true)} style={{ ...POIGNEE, left: 0 }} />}
                        {mobile && <span aria-hidden onPointerDown={(e) => debuter(e, s, "fin")} onPointerMove={bouger} onPointerUp={() => finir(false)} onPointerCancel={() => finir(true)} style={{ ...POIGNEE, right: 0, borderRight: `3px solid ${alpha(texte, 0.55)}` }} />}
                      </div>
                    );
                  })}
                </div>
              </div>
            )),
          ])}
        </div>
      </div>
    </section>
  );
}
