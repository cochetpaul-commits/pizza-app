"use client";

import { ouvrirVoletProduit } from "@/lib/voletProduit";
import { useVoirMontants } from "@/lib/useVoirMontants";
import type { CSSProperties } from "react";
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd";
import { SmartSelect, type SmartSelectOption } from "@/components/SmartSelect";
import type { Ingredient } from "@/types/ingredients";
import type { RecipeIngredientMeta } from "@/lib/recipeMeta";
import { ALLERGEN_SHORT } from "@/lib/allergens";
import type { CpuByUnit } from "@/lib/offerPricing";
import { StepperInput } from "@/components/StepperInput";

export interface IngredientLine {
  id: string;
  ingredient_id: string;
  qty: number | "";
  unit: string;
  sort_order: number;
}

interface Props {
  droppableId?: string;
  items: IngredientLine[];
  ingredients: Ingredient[];
  priceByIngredient: Record<string, CpuByUnit>;
  units: string[];
  onChange: (items: IngredientLine[]) => void;
  priceLabelByIngredient?: Record<string, string>;
  /** Paramètres produit structurés (charte) : pastilles cond/fournisseur + allergènes */
  metaByIngredient?: Record<string, RecipeIngredientMeta>;
  /** id of the pivot ingredient; shows ★/☆ on each row */
  pivotId?: string | null;
  onPivotChange?: (id: string | null) => void;
  /** When true, skip internal DragDropContext — parent handles it */
  externalDragContext?: boolean;
  /** Base path for the current recipe page, used for "back" link from ingredient edit */
  returnUrl?: string;
  /** « tableau » (bureau, 10/10/2026) : une ligne par ingrédient, comme le tableau des produits ; « cartes » : fiches empilées (téléphone) */
  mode?: "cartes" | "tableau";
}

const TH_ING: CSSProperties = { background: "#faf7f1", fontSize: 10.5, letterSpacing: ".08em", textTransform: "uppercase", color: "#a39d92", fontWeight: 600, whiteSpace: "nowrap" };
const COLONNES_ING = "18px minmax(180px, 1.5fr) minmax(120px, 1fr) 96px 64px 64px 26px";
const HAUTEUR = 30; // hauteur commune de tous les champs d'une ligne (stepper, unité, nom, croix)
const CHAMP_ING: CSSProperties = { height: HAUTEUR, borderRadius: 8, border: "1px solid #ddd6c8", fontSize: 13, background: "#fff", boxSizing: "border-box" };

function tmpId() {
  return `tmp-${Math.random().toString(36).slice(2)}`;
}

function fmtMoney(v: number) {
  return v.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Map any unit string to the 3 canonical units: g, cL, pcs */
export function normalizeUnit(u: string | null | undefined): string {
  const s = (u ?? "g").toLowerCase().trim();
  if (s === "g" || s === "kg") return "g";
  if (s === "ml" || s === "cl" || s === "l") return "cL";
  if (s === "pc" || s === "pcs" || s === "pce" || s === "piece" || s === "pièce") return "pcs";
  return "g";
}

/** Returns true if the ingredient is liquid and has no density set */
/**
 * Densité manquante ET utile au coût (10/12/2026) : le prix n'existe que dans l'autre dimension
 * (liquide acheté au kilo et dosé en cl, ou l'inverse), donc le coût repose sur 1 g/ml.
 * Un liquide acheté au litre et dosé en cl n'est plus signalé : sa densité ne change rien au coût.
 */
function isMissingDensity(ing: Ingredient | undefined, line: IngredientLine, cpu?: CpuByUnit): boolean {
  if (!ing || !cpu) return false;
  if (ing.density_g_per_ml != null && ing.density_g_per_ml > 0) return false;
  const unit = line.unit.toLowerCase();
  const parPiece = cpu.pcs != null && cpu.pcs > 0;
  const aMl = (cpu.ml != null && cpu.ml > 0) || (parPiece && !!ing.piece_volume_ml && ing.piece_volume_ml > 0);
  const aG = (cpu.g != null && cpu.g > 0) || (parPiece && !!ing.piece_weight_g && ing.piece_weight_g > 0);
  if (unit === "cl" || unit === "ml" || unit === "l") return !aMl && aG;
  if (unit === "g" || unit === "kg") return !aG && aMl;
  return false;
}

function computeCost(line: IngredientLine, cpu: CpuByUnit | undefined, ing?: Ingredient): number | null {
  if (!cpu || line.qty === "" || !(Number(line.qty) > 0)) return null;
  const qty = Number(line.qty);
  const unit = line.unit.toLowerCase();

  // Derive missing cpu entries from ingredient meta (piece_weight_g, piece_volume_ml, density)
  const eff: CpuByUnit = { ...cpu };
  const pwg = ing?.piece_weight_g ?? null;
  const pvm = ing?.piece_volume_ml ?? null;
  const dens = ing?.density_g_per_ml ?? null;
  if (eff.g == null && eff.pcs != null && pwg && pwg > 0) eff.g = eff.pcs / pwg;
  if (eff.ml == null && eff.pcs != null && pvm && pvm > 0) eff.ml = eff.pcs / pvm;
  if (eff.g == null && eff.ml != null && dens && dens > 0) eff.g = eff.ml / dens;
  if (eff.ml == null && eff.g != null && dens && dens > 0) eff.ml = eff.g * dens;
  if (eff.pcs == null && eff.g != null && pwg && pwg > 0) eff.pcs = eff.g * pwg;
  if (eff.pcs == null && eff.ml != null && pvm && pvm > 0) eff.pcs = eff.ml * pvm;

  // Dernier recours : densité 1 g/ml (l'avertissement « Densité manquante —
  // prix estimé avec 1g/ml » est déjà affiché sur la ligne dans ce cas).
  if (eff.g == null && eff.ml != null) eff.g = eff.ml;
  if (eff.ml == null && eff.g != null) eff.ml = eff.g;

  if ((unit === "g" || unit === "kg") && eff.g) {
    return eff.g * (unit === "kg" ? qty * 1000 : qty);
  }
  if ((unit === "ml" || unit === "cl" || unit === "l") && eff.ml) {
    const factor = unit === "cl" ? 10 : unit === "l" ? 1000 : 1;
    return eff.ml * qty * factor;
  }
  if ((unit === "pc" || unit === "pcs") && eff.pcs) {
    return eff.pcs * qty;
  }
  return null;
}

export function IngredientListDnD({
  droppableId = "ingredients",
  items, ingredients, priceByIngredient, units, onChange, priceLabelByIngredient,
  metaByIngredient, pivotId, onPivotChange, externalDragContext, returnUrl, mode = "cartes",
}: Props) {
  const tableau = mode === "tableau";
  // Montants réservés aux administrateurs et managers (05/11/2026)
  const voirMontants = useVoirMontants();
  const ingredientOptions: SmartSelectOption[] = ingredients.map(i => {
    const isMaison = i.source === "recette_maison";
    let rightBottom = voirMontants ? priceLabelByIngredient?.[i.id] ?? undefined : undefined;
    if (voirMontants && isMaison && i.purchase_price && i.purchase_price > 0) {
      const pul = (i.purchase_unit_label ?? "kg").toLowerCase().trim();
      const unitLabel = pul === "l" ? "€/L" : pul === "pc" || pul === "pcs" ? "€/pc" : "€/kg";
      rightBottom = `maison · ${i.purchase_price.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unitLabel}`;
    }
    const meta = metaByIngredient?.[i.id];
    return { id: i.id, name: i.name, category: i.category, rightBottom, isPreparation: isMaison, supplier: meta?.fournisseur ?? null, supplierColor: meta?.fournisseurColor ?? null };
  });

  function onDragEnd(result: DropResult) {
    if (!result.destination) return;
    const reordered = Array.from(items);
    const [removed] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, removed);
    onChange(reordered.map((item, i) => ({ ...item, sort_order: i })));
  }

  function updateLine(id: string, patch: Partial<IngredientLine>) {
    onChange(items.map(item => item.id === id ? { ...item, ...patch } : item));
  }

  function removeLine(id: string) {
    onChange(items.filter(item => item.id !== id).map((item, i) => ({ ...item, sort_order: i })));
  }

  function addLine() {
    onChange([...items, {
      id: tmpId(),
      ingredient_id: "",
      qty: "",
      unit: units[0] ?? "g",
      sort_order: items.length,
    }]);
  }

  const droppableContent = (
        <Droppable droppableId={droppableId}>
          {(provided) => (
            <div ref={provided.innerRef} {...provided.droppableProps} style={tableau ? { display: "flex", flexDirection: "column" } : { display: "flex", flexDirection: "column", gap: 6 }}>
              {tableau && items.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: COLONNES_ING, gap: 8, alignItems: "center", padding: "6px 4px", borderBottom: "1px solid #ddd6c8" }}>
                  <span /><span style={TH_ING}>Ingrédient</span><span style={TH_ING}>Prix · fournisseur</span>
                  <span style={{ ...TH_ING, textAlign: "center" }}>Qté</span><span style={TH_ING}>Unité</span><span style={{ ...TH_ING, textAlign: "right" }}>Coût</span><span />
                </div>
              )}
              {items.map((line, i) => {
                const cpu = priceByIngredient[line.ingredient_id];
                const ing = ingredients.find(ig => ig.id === line.ingredient_id);
                const cost = voirMontants ? computeCost(line, cpu, ing) : null;
                const densityMissing = isMissingDensity(ing, line, cpu);
                const meta = line.ingredient_id ? metaByIngredient?.[line.ingredient_id] : undefined;
                const changerIngredient = (id: string) => {
                  const ingFound = ingredients.find(ii => ii.id === id);
                  updateLine(line.id, { ingredient_id: id, unit: normalizeUnit(ingFound?.default_unit) });
                };

                return (
                  <Draggable key={line.id} draggableId={line.id} index={i}>
                    {(drag, snapshot) => tableau ? (
                      <div ref={drag.innerRef} {...drag.draggableProps} className="ing-ligne"
                        style={{ display: "grid", gridTemplateColumns: COLONNES_ING, gap: 8, alignItems: "center", padding: "5px 4px", borderBottom: "1px solid #f0ebe2", background: snapshot.isDragging ? "#fff" : "transparent", ...drag.draggableProps.style }}>
                        <span {...drag.dragHandleProps} style={{ fontSize: 15, color: "#b0a89a", cursor: "grab", userSelect: "none", textAlign: "center" }}>⠿</span>
                        <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 4 }}>
                          {onPivotChange && (
                            <button type="button" onClick={() => { if (line.ingredient_id) onPivotChange(pivotId === line.ingredient_id ? null : line.ingredient_id); }} title="Définir comme ingrédient pivot"
                              style={{ background: "none", border: "none", flexShrink: 0, fontSize: 15, padding: 0, lineHeight: 1, cursor: line.ingredient_id ? "pointer" : "default", color: line.ingredient_id && pivotId === line.ingredient_id ? "#D97706" : "#ccc" }}>
                              {line.ingredient_id && pivotId === line.ingredient_id ? "★" : "☆"}
                            </button>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <SmartSelect options={ingredientOptions} value={line.ingredient_id} onChange={changerIngredient} placeholder="Ingrédient…" inputStyle={{ height: HAUTEUR, fontSize: 13, fontWeight: 600, boxSizing: "border-box" }} />
                          </div>
                          {line.ingredient_id && (
                            <a href={`/ingredients?edit=${line.ingredient_id}${returnUrl ? `&back=${encodeURIComponent(returnUrl)}` : ""}`} onClick={(e) => { if (ouvrirVoletProduit(line.ingredient_id)) e.preventDefault(); }} title="Modifier le produit" style={{ flexShrink: 0, color: "#9a8f84", display: "flex" }}>
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17L17 7" /><path d="M7 7h10v10" /></svg>
                            </a>
                          )}
                        </div>
                        <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#9a8f84", fontWeight: 600, overflow: "hidden", whiteSpace: "nowrap" }} title={meta ? [meta.prix, meta.perKg, meta.cond, meta.fournisseur].filter(Boolean).join(" · ") : undefined}>
                          {meta ? (
                            <>
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{meta.perKg || meta.prix || "—"}</span>
                              {meta.fournisseur && <span className="pastille" style={{ "--pastille-c": meta.fournisseurColor ?? "#b0a894", flexShrink: 0 } as CSSProperties}>{meta.fournisseur}</span>}
                              {densityMissing && <span title="Densité manquante : prix estimé avec 1 g/ml" style={{ color: "#d97706", flexShrink: 0 }}>⚠</span>}
                            </>
                          ) : voirMontants && line.ingredient_id && priceLabelByIngredient?.[line.ingredient_id] ? (
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{priceLabelByIngredient[line.ingredient_id]}</span>
                          ) : <span>—</span>}
                        </div>
                        <div style={{ display: "flex", justifyContent: "center" }}>
                          <StepperInput value={line.qty} onChange={v => updateLine(line.id, { qty: v })} step={0.5} min={0} placeholder="Qté" />
                        </div>
                        <select value={line.unit} onChange={e => updateLine(line.id, { unit: e.target.value })} style={{ ...CHAMP_ING, padding: "0 4px", width: "100%" }}>
                          {units.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                        <span style={{ textAlign: "right", fontSize: 13, fontWeight: 700, color: cost != null ? "#1a1a1a" : "#9a8f84", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                          {cost != null ? `${fmtMoney(cost)} €` : voirMontants ? "—" : ""}
                        </span>
                        <button type="button" onClick={() => removeLine(line.id)} aria-label="Retirer" style={{ width: 26, height: HAUTEUR, borderRadius: 6, border: "none", background: "transparent", color: "#b0a89a", fontSize: 12, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>✕</button>
                      </div>
                    ) : (
                      <div
                        ref={drag.innerRef}
                        {...drag.draggableProps}
                        style={{
                          display: "flex", flexDirection: "column", gap: 2,
                          background: snapshot.isDragging ? "rgba(255,255,255,0.92)" : "rgba(255,255,255,0.55)",
                          borderRadius: 10, padding: "5px 8px",
                          border: "1px solid rgba(217,199,182,0.7)",
                          ...drag.draggableProps.style,
                        }}
                      >
                        {/* Row 1: Handle + Name + edit link */}
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span
                            {...drag.dragHandleProps}
                            style={{ fontSize: 16, color: "#b0a89a", cursor: "grab", userSelect: "none", flexShrink: 0 }}
                          >⠿</span>

                          {onPivotChange && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!line.ingredient_id) return;
                                onPivotChange(pivotId === line.ingredient_id ? null : line.ingredient_id);
                              }}
                              title="Définir comme ingrédient pivot"
                              style={{
                                background: "none", border: "none", flexShrink: 0,
                                fontSize: 16, padding: "0 1px", lineHeight: 1,
                                cursor: line.ingredient_id ? "pointer" : "default",
                                color: line.ingredient_id && pivotId === line.ingredient_id ? "#D97706" : "#ccc",
                              }}
                            >
                              {line.ingredient_id && pivotId === line.ingredient_id ? "★" : "☆"}
                            </button>
                          )}

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <SmartSelect
                              options={ingredientOptions}
                              value={line.ingredient_id}
                              onChange={changerIngredient}
                              placeholder="Ingrédient…"
                              inputStyle={{ height: HAUTEUR, fontSize: 13, boxSizing: "border-box" }}
                            />
                          </div>

                          {line.ingredient_id && (
                            <a
                              href={`/ingredients?edit=${line.ingredient_id}${returnUrl ? `&back=${encodeURIComponent(returnUrl)}` : ""}`}
                              onClick={(e) => { if (ouvrirVoletProduit(line.ingredient_id)) e.preventDefault(); }}
                              title="Modifier"
                              style={{
                                flexShrink: 0, width: 24, height: 24, borderRadius: 6,
                                display: "flex", alignItems: "center", justifyContent: "center",
                                color: "#9a8f84", textDecoration: "none",
                              }}
                            >
                              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M7 17L17 7" /><path d="M7 7h10v10" />
                              </svg>
                            </a>
                          )}
                        </div>

                        {/* Paramètres produit (charte) : prix · pastilles cond/fournisseur, allergènes dessous */}
                        {line.ingredient_id && metaByIngredient?.[line.ingredient_id] ? (() => {
                          const m = metaByIngredient[line.ingredient_id];
                          return (
                            <div style={{ display: "flex", flexDirection: "column", gap: 2, paddingLeft: 24 }}>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                                {m.prix && (
                                  <span style={{ fontSize: 10.5, color: "#9a8f84", fontWeight: 600 }}>
                                    {m.prix}{m.perKg ? ` · ${m.perKg}` : ""}
                                  </span>
                                )}
                                {m.cond && <span className="pastille-cadre">{m.cond}</span>}
                                {m.fournisseur && (
                                  <span className="pastille" style={{ "--pastille-c": m.fournisseurColor ?? "#b0a894" } as CSSProperties}>
                                    {m.fournisseur}
                                  </span>
                                )}
                              </div>
                              {m.allergenes.length > 0 && (
                                <div style={{ display: "flex", gap: 3, flexWrap: "wrap" }}>
                                  {m.allergenes.map(a => (
                                    <span key={a} title={a} style={{ fontSize: 8.5, fontWeight: 800, padding: "1px 4px", borderRadius: 4, background: "rgba(220,38,38,0.08)", color: "#DC2626", border: "1px solid rgba(220,38,38,0.2)" }}>
                                      {ALLERGEN_SHORT[a as keyof typeof ALLERGEN_SHORT] ?? a}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })() : voirMontants && line.ingredient_id && priceLabelByIngredient?.[line.ingredient_id] ? (
                          <div style={{ fontSize: 11, color: "#9a8f84", paddingLeft: 24, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {priceLabelByIngredient[line.ingredient_id]}
                          </div>
                        ) : null}

                        {/* Row 2 : − qté + centrés, coût en pastille, croix à droite */}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                          <StepperInput
                            value={line.qty}
                            onChange={v => updateLine(line.id, { qty: v })}
                            step={0.5} min={0}
                            placeholder="Qté"
                          />

                          <select
                            value={line.unit}
                            onChange={e => updateLine(line.id, { unit: e.target.value })}
                            style={{ ...CHAMP_ING, padding: "0 6px" }}
                          >
                            {units.map(u => <option key={u} value={u}>{u}</option>)}
                          </select>

                          <span className={cost != null ? "pastille-ronde" : undefined} style={{ fontSize: 11, height: HAUTEUR, boxSizing: "border-box", display: "inline-flex", alignItems: "center", padding: cost != null ? "0 9px" : undefined, color: cost != null ? undefined : "#9a8f84", fontWeight: 700, flexShrink: 0 }}>
                            {cost != null ? `${fmtMoney(cost)} €` : voirMontants ? "—" : ""}
                          </span>

                          <button
                            type="button"
                            onClick={() => removeLine(line.id)}
                            style={{
                              ...CHAMP_ING, flexShrink: 0, width: HAUTEUR, color: "#9a8f84",
                              fontSize: 12, cursor: "pointer", display: "flex",
                              alignItems: "center", justifyContent: "center", padding: 0,
                            }}
                          >✕</button>
                        </div>

                        {/* Density warning for liquids — pas de lien pour eviter
                            la perte du form en cours (target=_blank est ignore
                            sur mobile/PWA et navigue dans la page courante). */}
                        {densityMissing && (
                          <span
                            style={{
                              width: "100%", fontSize: 11, color: "#d97706",
                              marginTop: 2, paddingLeft: 24,
                            }}
                          >
                            ⚠️ Densité manquante — prix estimé avec 1g/ml
                          </span>
                        )}
                      </div>
                    )}
                  </Draggable>
                );
              })}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
  );

  return (
    <div>
      {externalDragContext ? droppableContent : (
        <DragDropContext onDragEnd={onDragEnd}>{droppableContent}</DragDropContext>
      )}

      <style>{`.ing-ligne:hover{background:#faf8f4}`}</style>
      <button
        type="button"
        onClick={addLine}
        style={{
          marginTop: tableau ? 8 : 10, padding: "6px 14px", borderRadius: 8,
          border: "1.5px dashed rgba(217,199,182,0.9)", background: "transparent",
          color: "#6f6a61", fontSize: 13, fontWeight: 600, cursor: "pointer",
        }}
      >+ Ajouter un ingrédient</button>
    </div>
  );
}
