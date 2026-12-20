"use client";

import { useState, type ReactNode } from "react";
import { Calendar, Check, Clock, Coffee, MapPin, NotebookPen, Tag, Utensils } from "lucide-react";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { ACCENT, ATTENTION, BON, BORD, BTN, CADRE, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, pastille } from "@/components/ui/charte";
import { TRIS, teinte, type Tri } from "@/lib/planning/affichage";

/* Volets du planning sur téléphone et tablette (20/12/2026) : la fiche d'un service avec sa validation
   en un toucher, les options d'affichage, et les alertes avec la dépublication. */

const LIGNE = { display: "flex", alignItems: "center", gap: 14, padding: "13px 0" } as const;
const ICONE = { width: 38, height: 38, borderRadius: 11, display: "grid", placeItems: "center", flexShrink: 0 } as const;

function Ligne({ icone, libelle, children, premier }: { icone: ReactNode; libelle: string; children: ReactNode; premier?: boolean }) {
  return (
    <div style={{ ...LIGNE, borderTop: premier ? "none" : `1px solid ${BORD}` }}>
      {icone}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12.5, color: MUTED }}>{libelle}</div>
        <div style={{ fontSize: 16, color: SOMBRE, overflowWrap: "anywhere" }}>{children}</div>
      </div>
    </div>
  );
}

export type FicheShiftDonnees = {
  nom: string; initiales: string; lieu: string; date: string; debut: string; fin: string; pause: string; etiquette: string | null; repas: string | null; note: string | null;
  couleur: string; etat: "brouillon" | "publié" | "validé"; reel: string | null; signature?: string | null;
};

export function FicheShift({ d, modifiable, validable, occupe, onFermer, onModifier, onValider, onDevalider }: {
  d: FicheShiftDonnees; modifiable: boolean; validable: boolean; occupe: boolean;
  onFermer: () => void; onModifier: () => void; onValider: () => void; onDevalider: () => void;
}) {
  const fond = teinte(d.couleur, 0.22);
  const ic = (n: ReactNode) => <span style={{ ...ICONE, background: fond, color: SOMBRE }}>{n}</span>;
  const etat = d.etat === "validé" ? pastille(BON) : d.etat === "brouillon" ? pastille(MUTED) : pastille(ACCENT);
  return (
    <VoletDroit
      titre="Informations du service" sousTitre={<span style={etat}>{d.etat === "validé" ? "Validé" : d.etat === "brouillon" ? "Brouillon" : "Publié"}</span>} onFermer={onFermer} largeur={460}
      pied={modifiable ? (
        <div style={{ display: "flex", gap: 10, width: "100%" }}>
          <button type="button" disabled={occupe} onClick={onModifier} style={{ ...BTN, flex: 1, minHeight: 46, fontWeight: 700 }}>Modifier</button>
          {d.etat === "validé"
            ? <button type="button" disabled={occupe} onClick={onDevalider} style={{ ...BTN, flex: 1, minHeight: 46, fontWeight: 700, color: MAUVAIS }}>Dévalider</button>
            : validable && <button type="button" disabled={occupe} onClick={onValider} style={{ ...BTN, flex: 1, minHeight: 46, fontWeight: 700, background: BON, borderColor: BON, color: "#fff" }}>Valider</button>}
        </div>
      ) : undefined}
    >
      <div style={{ display: "grid", gap: 12 }}>
        <div style={{ ...CADRE, padding: "0 16px" }}>
          <Ligne premier libelle="Collaborateur" icone={<span style={{ ...ICONE, borderRadius: 19, background: fond, color: SOMBRE, fontFamily: OSWALD, fontWeight: 700, fontSize: 14 }}>{d.initiales}</span>}>{d.nom}</Ligne>
        </div>
        <div style={{ ...CADRE, padding: "0 16px" }}>
          <Ligne premier libelle="Date" icone={ic(<Calendar size={19} />)}>{d.date}</Ligne>
          <Ligne libelle="Lieu" icone={ic(<MapPin size={19} />)}>{d.lieu}</Ligne>
          <Ligne libelle="Début" icone={ic(<Clock size={19} />)}>{d.debut}</Ligne>
          <Ligne libelle="Fin" icone={ic(<Clock size={19} />)}>{d.fin}</Ligne>
          {d.reel && <Ligne libelle="Heures réelles retenues" icone={ic(<Clock size={19} />)}><b style={{ color: BON }}>{d.reel}</b></Ligne>}
          {d.etat === "validé" && <Ligne libelle="Validé" icone={ic(<Check size={19} />)}>{d.signature ?? "dans Combo"}</Ligne>}
        </div>
        <div style={{ ...CADRE, padding: "0 16px" }}>
          <Ligne premier libelle="Pause" icone={ic(<Coffee size={19} />)}>{d.pause}</Ligne>
          <Ligne libelle="Étiquette" icone={ic(<Tag size={19} />)}>{d.etiquette ?? "Aucune"}</Ligne>
          <Ligne libelle="Repas" icone={ic(<Utensils size={19} />)}>{d.repas ?? "Aucun"}</Ligne>
          {d.note && <Ligne libelle="Note" icone={ic(<NotebookPen size={19} />)}>{d.note}</Ligne>}
        </div>
        {!modifiable && <p style={{ margin: 0, fontSize: 12.5, color: MUTED }}>Ce service n{"'"}est pas dans une équipe que tu gères : lecture seule.</p>}
        {modifiable && validable && d.etat !== "validé" && <p style={{ margin: 0, fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>« Valider » retient les heures prévues. Pour retenir d{"'"}autres heures, passe par « Modifier » ou par le Contrôle du jour.</p>}
      </div>
    </VoletDroit>
  );
}

function Bascule({ libelle, actif, onChange, premier }: { libelle: string; actif: boolean; onChange: (v: boolean) => void; premier?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={actif} onClick={() => onChange(!actif)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, width: "100%", padding: "14px 0", border: "none", borderTop: premier ? "none" : `1px solid ${BORD}`, background: "none", fontFamily: "inherit", fontSize: 15.5, color: SOMBRE, cursor: "pointer", textAlign: "left" }}>
      <span>{libelle}</span>
      <span aria-hidden style={{ width: 46, height: 28, borderRadius: 14, background: actif ? ACCENT : "#cfc8ba", position: "relative", flexShrink: 0, transition: "background 0.15s" }}>
        <span style={{ position: "absolute", top: 3, left: actif ? 21 : 3, width: 22, height: 22, borderRadius: 11, background: "#fff", transition: "left 0.15s" }} />
      </span>
    </button>
  );
}

export type OptionsAffichage = { grouper: boolean; absences: boolean; aPourvoir: boolean };

export function AffichageJour({ options, tri, onOptions, onTri, onFermer }: {
  options: OptionsAffichage; tri: Tri; onOptions: (o: OptionsAffichage) => void; onTri: (t: Tri) => void; onFermer: () => void;
}) {
  return (
    <VoletDroit titre="Affichage" onFermer={onFermer} largeur={420}>
      <div style={{ display: "grid", gap: 8 }}>
        <div style={INTERTITRE}>Grouper par</div>
        <div style={{ ...CADRE, padding: "0 16px" }}><Bascule premier libelle="Grouper par équipe" actif={options.grouper} onChange={(v) => onOptions({ ...options, grouper: v })} /></div>
        <div style={{ ...INTERTITRE, marginTop: 10 }}>Trier par</div>
        <div role="radiogroup" aria-label="Trier les services" style={{ ...CADRE, padding: "0 16px" }}>
          {TRIS.map((t, i) => (
            <button key={t.cle} type="button" role="radio" aria-checked={tri === t.cle} onClick={() => onTri(t.cle)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "14px 0", border: "none", borderTop: i ? `1px solid ${BORD}` : "none", background: "none", fontFamily: "inherit", fontSize: 15.5, color: SOMBRE, cursor: "pointer", textAlign: "left" }}>
              <span aria-hidden style={{ width: 22, height: 22, borderRadius: 11, boxSizing: "border-box", border: tri === t.cle ? `7px solid ${ACCENT}` : `1.5px solid ${BORD}`, background: "#fff", flexShrink: 0 }} />
              {t.cle === "heure" ? "Ordre chronologique" : t.cle === "nom" ? "Collaborateurs (de A à Z)" : "Étiquettes (de A à Z)"}
            </button>
          ))}
        </div>
        <div style={{ ...INTERTITRE, marginTop: 10 }}>Afficher</div>
        <div style={{ ...CADRE, padding: "0 16px" }}>
          <Bascule premier libelle="Absences" actif={options.absences} onChange={(v) => onOptions({ ...options, absences: v })} />
          <Bascule libelle="Services à pourvoir" actif={options.aPourvoir} onChange={(v) => onOptions({ ...options, aPourvoir: v })} />
        </div>
      </div>
    </VoletDroit>
  );
}

export type AlerteListe = { nom: string; libelle: string; detail: string; bloquante: boolean; jour: string };

export function AlertesEtPublication({ alertes, publies, occupe, onDepublier, onFermer }: {
  alertes: AlerteListe[]; publies: number; occupe: boolean; onDepublier: () => void; onFermer: () => void;
}) {
  const [confirme, setConfirme] = useState(false);
  return (
    <VoletDroit titre="Alertes et publication" onFermer={onFermer} largeur={460}>
      <div style={{ display: "grid", gap: 8 }}>
        <div style={INTERTITRE}>Alertes de la semaine ({alertes.length})</div>
        {alertes.length === 0
          ? <div style={{ ...CADRE, padding: "16px", color: MUTED, fontSize: 14 }}>Aucune alerte sur cette semaine.</div>
          : (
            <div style={{ ...CADRE, padding: "0 16px" }}>
              {alertes.map((a, i) => (
                <div key={i} style={{ padding: "12px 0", borderTop: i ? `1px solid ${BORD}` : "none", display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                    <span style={{ fontWeight: 700, fontSize: 14.5, minWidth: 0 }}>{a.nom}</span>
                    <span style={{ ...pastille(a.bloquante ? MAUVAIS : ATTENTION), flexShrink: 0 }}>{a.bloquante ? "Bloquante" : "Non bloquante"}</span>
                  </div>
                  <div style={{ fontSize: 13.5, color: SOMBRE }}>{a.jour} · {a.libelle}</div>
                  <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>{a.detail}</div>
                </div>
              ))}
            </div>
          )}
        <div style={{ ...INTERTITRE, marginTop: 12 }}>Publication</div>
        <div style={{ ...CADRE, padding: "14px 16px", display: "grid", gap: 10 }}>
          <div style={{ fontSize: 13.5, color: publies ? SOMBRE : MUTED, lineHeight: 1.45 }}>
            {publies ? `${publies} service${publies > 1 ? "s" : ""} publié${publies > 1 ? "s" : ""} sur cette semaine. Dépublier les repasse en brouillon : l'équipe ne les voit plus. Les services validés ne bougent pas, et personne n'est prévenu.` : "Aucun service publié à dépublier sur cette semaine."}
          </div>
          {publies > 0 && (confirme
            ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" disabled={occupe} onClick={onDepublier} style={{ ...BTN, background: MAUVAIS, borderColor: MAUVAIS, color: "#fff", fontWeight: 700 }}>Confirmer la dépublication</button>
                <button type="button" onClick={() => setConfirme(false)} style={BTN}>Annuler</button>
              </div>
            )
            : <button type="button" onClick={() => setConfirme(true)} style={{ ...BTN, color: MAUVAIS, fontWeight: 700, justifySelf: "start" }}>Dépublier la semaine</button>)}
        </div>
      </div>
    </VoletDroit>
  );
}
