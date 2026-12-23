import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/pushNotify";
import { ajouterJours } from "@/lib/planning/semaine";
import { equipeDe, gereesDuCompte, peutGerer } from "@/lib/planning/equipesGerees";
import { empechement, phraseService, refusProposition, refusService, type AbsenceEchange, type ShiftEchange, type StatutEchange } from "@/lib/planning/echanges";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Échange de services entre salariés (22/12/2026).
 * GET                → mes demandes : reçues et envoyées
 * GET ?pour=<shift>  → les collègues à qui je peux proposer ce service, et leurs services à prendre en échange
 * GET ?etab=<id>     → (responsable) les échanges de l'établissement à valider ou en attente du collègue
 * POST { action: "proposer", shift_id, cible_id, shift_retour_id?, message? }
 * POST { action: "repondre", id, accepte }   le collègue
 * POST { action: "annuler", id }             le demandeur
 * POST { action: "decider", id, valide, motif? }   un responsable : c'est là que les services changent de personne
 */
const COLS_SHIFT = "id, employe_id, etablissement_id, date, heure_debut, heure_fin, statut, poste_id";
const COLS_ECHANGE = "id, etablissement_id, shift_id, demandeur_id, cible_id, shift_retour_id, message, statut, refuse_par, motif, created_at, decide_par_nom, decide_le";
type Echange = { id: string; etablissement_id: string; shift_id: string; demandeur_id: string; cible_id: string; shift_retour_id: string | null; message: string | null; statut: StatutEchange; refuse_par: string | null; motif: string | null; created_at: string; decide_par_nom: string | null; decide_le: string | null };
type Shift = ShiftEchange & { poste_id: string | null };
type Fiche = { id: string; prenom: string | null; nom: string | null; auth_user_id: string | null; actif: boolean; etablissement_id: string | null; etablissements_ids: string[] | null; equipes_access: string[] | null; equipes_gerees?: unknown; postes: { equipe: string | null } | { equipe: string | null }[] | null };
const COLS_FICHE = "id, prenom, nom, auth_user_id, actif, etablissement_id, etablissements_ids, equipes_access, equipes_gerees, postes(equipe)";

const erreur = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const aujourdhuiParis = () => new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
const etabsDe = (f: Fiche) => [...new Set([f.etablissement_id, ...(f.etablissements_ids ?? [])].filter(Boolean))] as string[];
const equipeFiche = (f: Fiche) => equipeDe(Array.isArray(f.postes) ? f.postes[0]?.equipe : f.postes?.equipe, f.equipes_access);
const nomComplet = (f?: Fiche) => (f ? [f.prenom, f.nom].filter(Boolean).join(" ") || "?" : "?");
const texte = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

async function quiAppelle(req: NextRequest) {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token) return null;
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth?.user) return null;
  const [{ data: profil }, { data: fiches }] = await Promise.all([
    supabaseAdmin.from("profiles").select("role, display_name, etablissements_access").eq("id", auth.user.id).maybeSingle(),
    supabaseAdmin.from("employes").select(COLS_FICHE).eq("auth_user_id", auth.user.id).eq("actif", true),
  ]);
  const mesFiches = (fiches ?? []) as unknown as Fiche[];
  const role = (profil?.role as string | undefined) ?? "";
  return {
    userId: auth.user.id, role, nom: (profil?.display_name as string | null) ?? null, fiches: mesFiches, mesIds: mesFiches.map((f) => f.id),
    etabsGeres: role === "group_admin" ? null : role === "manager" ? ((profil?.etablissements_access as string[] | null) ?? []) : ([] as string[]),
    gerees: role === "group_admin" ? null : gereesDuCompte(mesFiches),
  };
}
type Appelant = NonNullable<Awaited<ReturnType<typeof quiAppelle>>>;
const gereEtab = (a: Appelant, etab: string) => a.etabsGeres === null || a.etabsGeres.includes(etab);

async function shiftsPar(ids: (string | null)[]): Promise<Map<string, Shift>> {
  const l = [...new Set(ids.filter(Boolean))] as string[];
  if (!l.length) return new Map();
  const { data } = await supabaseAdmin.from("shifts").select(COLS_SHIFT).in("id", l);
  return new Map(((data ?? []) as Shift[]).map((s) => [s.id, s]));
}
async function fichesPar(ids: string[]): Promise<Map<string, Fiche>> {
  const l = [...new Set(ids)];
  if (!l.length) return new Map();
  const { data } = await supabaseAdmin.from("employes").select(COLS_FICHE).in("id", l);
  return new Map(((data ?? []) as unknown as Fiche[]).map((f) => [f.id, f]));
}
/** Les services et absences des personnes sur une plage de dates, pour repérer ce qui empêche un échange */
async function contexte(employes: string[], dates: string[]) {
  if (!employes.length || !dates.length) return { shifts: [] as Shift[], absences: [] as AbsenceEchange[] };
  const du = [...dates].sort()[0], au = [...dates].sort().slice(-1)[0];
  const [{ data: s }, { data: a }] = await Promise.all([
    supabaseAdmin.from("shifts").select(COLS_SHIFT).in("employe_id", employes).gte("date", du).lte("date", au),
    supabaseAdmin.from("absences").select("employe_id, date_debut, date_fin, statut").in("employe_id", employes).eq("statut", "valide").lte("date_debut", au).gte("date_fin", du),
  ]);
  return { shifts: (s ?? []) as Shift[], absences: (a ?? []) as AbsenceEchange[] };
}
async function etiquettes(shifts: Shift[]) {
  const ids = [...new Set(shifts.map((s) => s.poste_id).filter(Boolean))] as string[];
  if (!ids.length) return new Map<string, string>();
  const { data } = await supabaseAdmin.from("postes").select("id, nom, type").in("id", ids);
  return new Map((data ?? []).filter((p) => p.type === "etiquette").map((p) => [p.id as string, p.nom as string]));
}
async function prevenir(employeIds: string[], titre: string, corps: string, lien: string) {
  try {
    const { data } = await supabaseAdmin.from("employes").select("auth_user_id").in("id", employeIds);
    const comptes = [...new Set((data ?? []).map((e) => e.auth_user_id as string | null).filter(Boolean))] as string[];
    await prevenirComptes(comptes, titre, corps, lien);
  } catch (e) { console.error("[echanges] notification :", e instanceof Error ? e.message : e); }
}
async function prevenirComptes(comptes: string[], titre: string, corps: string, lien: string) {
  if (!comptes.length) return;
  await supabaseAdmin.from("notifications").insert(comptes.map((user_id) => ({ user_id, type: "planning", titre, corps, lien })));
  await Promise.allSettled(comptes.map((u) => notifyUsers([u], { title: titre, body: corps, url: lien })));
}
/** Les responsables de l'établissement (et les administrateurs), prévenus quand un échange attend leur validation */
async function prevenirResponsables(etab: string, titre: string, corps: string) {
  try {
    const { data } = await supabaseAdmin.from("profiles").select("id, role, etablissements_access, desactive_le").in("role", ["group_admin", "manager"]);
    const comptes = (data ?? []).filter((p) => !p.desactive_le && (p.role === "group_admin" || ((p.etablissements_access as string[] | null) ?? []).includes(etab))).map((p) => p.id as string);
    await prevenirComptes(comptes, titre, corps, "/rh/planning");
  } catch (e) { console.error("[echanges] notification responsables :", e instanceof Error ? e.message : e); }
}

/** Met un échange en forme pour l'écran */
function vue(e: Echange, shifts: Map<string, Shift>, fiches: Map<string, Fiche>, etiq: Map<string, string>, complet: boolean) {
  const service = (id: string | null) => {
    const s = id ? shifts.get(id) : undefined;
    return s ? { id: s.id, date: s.date, debut: s.heure_debut.slice(0, 5), fin: s.heure_fin.slice(0, 5), etiquette: s.poste_id ? etiq.get(s.poste_id) ?? null : null } : null;
  };
  const nom = (id: string) => (complet ? nomComplet(fiches.get(id)) : fiches.get(id)?.prenom ?? "?");
  return {
    id: e.id, statut: e.statut, message: e.message, refuse_par: e.refuse_par, motif: e.motif, cree_le: e.created_at, decide_par: e.decide_par_nom,
    demandeur: { id: e.demandeur_id, nom: nom(e.demandeur_id) }, cible: { id: e.cible_id, nom: nom(e.cible_id) },
    service: service(e.shift_id), retour: service(e.shift_retour_id), avec_retour: !!e.shift_retour_id,
  };
}

export async function GET(req: NextRequest) {
  const a = await quiAppelle(req);
  if (!a) return erreur("Non authentifié", 401);
  const ceJour = aujourdhuiParis();
  const pour = req.nextUrl.searchParams.get("pour");
  const etab = req.nextUrl.searchParams.get("etab");

  // Collègues à qui proposer un service
  if (pour) {
    const shift = (await shiftsPar([pour])).get(pour) ?? null;
    if (!shift || !a.mesIds.includes(shift.employe_id)) return erreur("Ce service n'est pas le tien.", 403);
    const { data: pts } = await supabaseAdmin.from("pointages").select("id").eq("shift_id", shift.id).limit(1);
    const non = refusService(shift, ceJour, (pts ?? []).length > 0);
    if (non) return erreur(non);
    const { data: gens } = await supabaseAdmin.from("employes").select(COLS_FICHE).eq("actif", true).or(`etablissement_id.eq.${shift.etablissement_id},etablissements_ids.cs.{${shift.etablissement_id}}`);
    const collegues = ((gens ?? []) as unknown as Fiche[]).filter((f) => !a.mesIds.includes(f.id) && f.auth_user_id);
    const au = ajouterJours(shift.date > ceJour ? shift.date : ceJour, 14);
    const { shifts, absences } = await contexte(collegues.map((c) => c.id), [ceJour, au]);
    const { data: enCours } = await supabaseAdmin.from("echanges_shifts").select("shift_id, shift_retour_id").in("statut", ["propose", "accepte"]).eq("etablissement_id", shift.etablissement_id);
    const pris = new Set((enCours ?? []).flatMap((x) => [x.shift_id as string, x.shift_retour_id as string | null]).filter(Boolean) as string[]);
    const monEquipe = equipeFiche(a.fiches.find((f) => f.id === shift.employe_id) ?? a.fiches[0]);
    const etiq = await etiquettes(shifts);
    return NextResponse.json({
      service: { id: shift.id, date: shift.date, debut: shift.heure_debut.slice(0, 5), fin: shift.heure_fin.slice(0, 5) },
      collegues: collegues.map((c) => ({
        id: c.id, nom: nomComplet(c), equipe: equipeFiche(c), meme_equipe: equipeFiche(c) === monEquipe,
        empechement: empechement(shift, c.id, shifts, absences),
        services: shifts.filter((s) => s.employe_id === c.id && s.statut === "publié" && s.date >= ceJour && !pris.has(s.id)).sort((x, y) => (x.date + x.heure_debut).localeCompare(y.date + y.heure_debut))
          .map((s) => ({ id: s.id, date: s.date, debut: s.heure_debut.slice(0, 5), fin: s.heure_fin.slice(0, 5), etiquette: s.poste_id ? etiq.get(s.poste_id) ?? null : null })),
      })).sort((x, y) => Number(y.meme_equipe) - Number(x.meme_equipe) || x.nom.localeCompare(y.nom, "fr")),
    });
  }

  // Vue du responsable
  if (etab) {
    if (a.role !== "group_admin" && a.role !== "manager") return erreur("Réservé aux responsables", 403);
    if (!gereEtab(a, etab)) return erreur("Établissement non géré", 403);
    const { data } = await supabaseAdmin.from("echanges_shifts").select(COLS_ECHANGE).eq("etablissement_id", etab).in("statut", ["propose", "accepte"]).order("created_at");
    const liste = (data ?? []) as Echange[];
    const shifts = await shiftsPar(liste.flatMap((e) => [e.shift_id, e.shift_retour_id]));
    const fiches = await fichesPar(liste.flatMap((e) => [e.demandeur_id, e.cible_id]));
    const ctx = await contexte([...fiches.keys()], [...shifts.values()].map((s) => s.date));
    const etiq = await etiquettes([...shifts.values()]);
    return NextResponse.json({
      echanges: liste.map((e) => {
        const s = shifts.get(e.shift_id), r = e.shift_retour_id ? shifts.get(e.shift_retour_id) : undefined;
        const soucis: string[] = [];
        const e1 = s ? empechement(s, e.cible_id, ctx.shifts, ctx.absences, e.shift_retour_id) : null;
        if (e1) soucis.push(`${fiches.get(e.cible_id)?.prenom ?? "Le collègue"} : ${e1}`);
        const e2 = r ? empechement(r, e.demandeur_id, ctx.shifts, ctx.absences, e.shift_id) : null;
        if (e2) soucis.push(`${fiches.get(e.demandeur_id)?.prenom ?? "Le demandeur"} : ${e2}`);
        const f1 = fiches.get(e.demandeur_id), f2 = fiches.get(e.cible_id);
        return { ...vue(e, shifts, fiches, etiq, true), soucis, gerable: peutGerer(a.gerees, f1 ? equipeFiche(f1) : null) && peutGerer(a.gerees, f2 ? equipeFiche(f2) : null) };
      }),
    });
  }

  // Mes demandes : en cours, et celles tranchées depuis moins de quinze jours
  if (!a.mesIds.length) return NextResponse.json({ recus: [], envoyes: [] });
  const depuis = new Date(Date.now() - 15 * 86400000).toISOString();
  const { data } = await supabaseAdmin.from("echanges_shifts").select(COLS_ECHANGE)
    .or(`demandeur_id.in.(${a.mesIds.join(",")}),cible_id.in.(${a.mesIds.join(",")})`).or(`statut.in.(propose,accepte),created_at.gte.${depuis}`).order("created_at", { ascending: false }).limit(40);
  const liste = (data ?? []) as Echange[];
  const shifts = await shiftsPar(liste.flatMap((e) => [e.shift_id, e.shift_retour_id]));
  const fiches = await fichesPar(liste.flatMap((e) => [e.demandeur_id, e.cible_id]));
  const etiq = await etiquettes([...shifts.values()]);
  const vues = liste.map((e) => ({ e, v: vue(e, shifts, fiches, etiq, false) }));
  return NextResponse.json({
    recus: vues.filter((x) => a.mesIds.includes(x.e.cible_id) && x.e.statut !== "annule").map((x) => x.v),
    envoyes: vues.filter((x) => a.mesIds.includes(x.e.demandeur_id)).map((x) => x.v),
  });
}

export async function POST(req: NextRequest) {
  const a = await quiAppelle(req);
  if (!a) return erreur("Non authentifié", 401);
  const corps = (await req.json().catch(() => ({}))) as { action?: string; id?: string; shift_id?: string; cible_id?: string; shift_retour_id?: string | null; message?: unknown; accepte?: boolean; valide?: boolean; motif?: unknown };
  const ceJour = aujourdhuiParis();

  if (corps.action === "proposer") {
    if (!corps.shift_id || !corps.cible_id) return erreur("Service et collègue requis");
    const avecRetour = !!corps.shift_retour_id;
    const shifts = await shiftsPar([corps.shift_id, corps.shift_retour_id ?? null]);
    const shift = shifts.get(corps.shift_id) ?? null, retour = avecRetour ? shifts.get(corps.shift_retour_id as string) ?? null : null;
    const cible = (await fichesPar([corps.cible_id])).get(corps.cible_id);
    const ids = [shift?.id, retour?.id].filter(Boolean) as string[];
    const [{ data: pts }, { data: enCours }] = await Promise.all([
      ids.length ? supabaseAdmin.from("pointages").select("shift_id").in("shift_id", ids) : Promise.resolve({ data: [] as { shift_id: string }[] }),
      ids.length ? supabaseAdmin.from("echanges_shifts").select("shift_id, shift_retour_id").in("statut", ["propose", "accepte"]).or(`shift_id.in.(${ids.join(",")}),shift_retour_id.in.(${ids.join(",")})`) : Promise.resolve({ data: [] as { shift_id: string; shift_retour_id: string | null }[] }),
    ]);
    const non = refusProposition({
      shift, retour, avecRetour, mesIds: a.mesIds, cibleId: corps.cible_id, cibleActive: !!cible?.actif, cibleEtabs: cible ? etabsDe(cible) : [], aujourdhui: ceJour,
      pointes: new Set((pts ?? []).map((p) => p.shift_id as string)),
      enCours: new Set((enCours ?? []).flatMap((x) => [x.shift_id as string, x.shift_retour_id as string | null]).filter(Boolean) as string[]),
    });
    if (non) return erreur(non);
    const s = shift as Shift;
    const { data: cree, error } = await supabaseAdmin.from("echanges_shifts").insert({ etablissement_id: s.etablissement_id, shift_id: s.id, demandeur_id: s.employe_id, cible_id: corps.cible_id, shift_retour_id: retour?.id ?? null, message: texte(corps.message, 200) }).select("id").single();
    if (error) return erreur(error.code === "23505" ? "Une demande est déjà en cours pour ce service." : "La demande n'a pas pu être enregistrée.", error.code === "23505" ? 400 : 500);
    const moi = a.fiches.find((f) => f.id === s.employe_id)?.prenom ?? "Un collègue";
    await prevenir([corps.cible_id], retour ? `${moi} te propose un échange` : `${moi} te propose un service`, retour ? `Son service du ${phraseService(s)} contre le tien du ${phraseService(retour)}.` : `Son service du ${phraseService(s)}.`, "/mon-planning");
    return NextResponse.json({ ok: true, id: cree?.id });
  }

  if (!corps.id) return erreur("Demande introuvable");
  const { data: ligne } = await supabaseAdmin.from("echanges_shifts").select(COLS_ECHANGE).eq("id", corps.id).maybeSingle();
  const e = ligne as Echange | null;
  if (!e) return erreur("Demande introuvable", 404);
  const maj = async (valeurs: Record<string, unknown>, attendu: StatutEchange[]) => {
    const { data, error } = await supabaseAdmin.from("echanges_shifts").update(valeurs).eq("id", e.id).in("statut", attendu).select("id");
    return !error && (data ?? []).length === 1;
  };
  const shifts = await shiftsPar([e.shift_id, e.shift_retour_id]);
  const s = shifts.get(e.shift_id), r = e.shift_retour_id ? shifts.get(e.shift_retour_id) : undefined;
  const fiches = await fichesPar([e.demandeur_id, e.cible_id]);
  const prenomDemandeur = fiches.get(e.demandeur_id)?.prenom ?? "Ton collègue", prenomCible = fiches.get(e.cible_id)?.prenom ?? "Ton collègue";
  const quoi = s ? `service du ${phraseService(s)}` : "service";

  if (corps.action === "annuler") {
    if (!a.mesIds.includes(e.demandeur_id)) return erreur("Cette demande n'est pas la tienne.", 403);
    if (!(await maj({ statut: "annule", decide_le: new Date().toISOString() }, ["propose", "accepte"]))) return erreur("Cette demande n'est plus en cours.");
    await prevenir([e.cible_id], `${prenomDemandeur} a annulé sa demande`, `Le ${quoi} reste à ${prenomDemandeur}.`, "/mon-planning");
    return NextResponse.json({ ok: true });
  }

  if (corps.action === "repondre") {
    if (!a.mesIds.includes(e.cible_id)) return erreur("Cette demande ne t'est pas adressée.", 403);
    if (corps.accepte) {
      const { data: pts } = await supabaseAdmin.from("pointages").select("shift_id").in("shift_id", [e.shift_id, e.shift_retour_id].filter(Boolean) as string[]);
      const pointes = new Set((pts ?? []).map((p) => p.shift_id as string));
      const non = refusService(s, ceJour, pointes.has(e.shift_id)) ?? (e.shift_retour_id ? refusService(r, ceJour, pointes.has(e.shift_retour_id)) : null);
      if (non) return erreur(non);
      if (!(await maj({ statut: "accepte", repondu_le: new Date().toISOString() }, ["propose"]))) return erreur("Cette demande n'est plus en attente.");
      await prevenir([e.demandeur_id], `${prenomCible} a accepté`, `Le ${quoi} attend la validation d'un responsable.`, "/mon-planning");
      await prevenirResponsables(e.etablissement_id, "Échange de service à valider", `${prenomDemandeur} et ${prenomCible} : ${quoi}.`);
    } else {
      if (!(await maj({ statut: "refuse", refuse_par: "collegue", repondu_le: new Date().toISOString() }, ["propose", "accepte"]))) return erreur("Cette demande n'est plus en cours.");
      await prevenir([e.demandeur_id], `${prenomCible} a refusé`, `Le ${quoi} reste à toi.`, "/mon-planning");
    }
    return NextResponse.json({ ok: true });
  }

  if (corps.action === "decider") {
    if (a.role !== "group_admin" && a.role !== "manager") return erreur("Réservé aux responsables", 403);
    if (!gereEtab(a, e.etablissement_id)) return erreur("Établissement non géré", 403);
    const f1 = fiches.get(e.demandeur_id), f2 = fiches.get(e.cible_id);
    if (!peutGerer(a.gerees, f1 ? equipeFiche(f1) : null) || !peutGerer(a.gerees, f2 ? equipeFiche(f2) : null)) return erreur("Cet échange concerne une équipe que tu ne gères pas.", 403);
    if (!corps.valide) {
      if (!(await maj({ statut: "refuse", refuse_par: "responsable", motif: texte(corps.motif, 200), decide_par_nom: a.nom, decide_le: new Date().toISOString() }, ["propose", "accepte"]))) return erreur("Cette demande n'est plus en cours.");
      await prevenir([e.demandeur_id, e.cible_id], "Échange refusé", `Le ${quoi} ne change pas de personne.${texte(corps.motif, 200) ? ` Motif : ${texte(corps.motif, 200)}` : ""}`, "/mon-planning");
      return NextResponse.json({ ok: true });
    }
    if (e.statut !== "accepte") return erreur("Le collègue n'a pas encore accepté.");
    // Tout se revérifie au moment de valider : les services ont pu bouger depuis la demande
    const { data: pts } = await supabaseAdmin.from("pointages").select("shift_id").in("shift_id", [e.shift_id, e.shift_retour_id].filter(Boolean) as string[]);
    const pointes = new Set((pts ?? []).map((p) => p.shift_id as string));
    const non = refusService(s, ceJour, pointes.has(e.shift_id)) ?? (e.shift_retour_id ? refusService(r, ceJour, pointes.has(e.shift_retour_id)) : null);
    if (non) return erreur(non);
    if (s!.employe_id !== e.demandeur_id || (r && r.employe_id !== e.cible_id)) return erreur("Un des services a changé de personne depuis la demande. Refuse cet échange et demande-leur de le refaire.");
    const ctx = await contexte([e.demandeur_id, e.cible_id], [s!.date, r?.date ?? s!.date]);
    const e1 = empechement(s!, e.cible_id, ctx.shifts, ctx.absences, e.shift_retour_id);
    if (e1) return erreur(`${nomComplet(f2)} ne peut pas prendre ce service : ${e1}.`);
    const e2 = r ? empechement(r, e.demandeur_id, ctx.shifts, ctx.absences, e.shift_id) : null;
    if (e2) return erreur(`${nomComplet(f1)} ne peut pas prendre le service en échange : ${e2}.`);
    // On verrouille la demande d'abord : deux validations en même temps n'appliquent l'échange qu'une fois
    if (!(await maj({ statut: "valide", decide_par_nom: a.nom, decide_le: new Date().toISOString() }, ["accepte"]))) return erreur("Cette demande n'est plus en attente de validation.");
    const { error: u1 } = await supabaseAdmin.from("shifts").update({ employe_id: e.cible_id }).eq("id", e.shift_id).eq("employe_id", e.demandeur_id);
    const { error: u2 } = r ? await supabaseAdmin.from("shifts").update({ employe_id: e.demandeur_id }).eq("id", r.id).eq("employe_id", e.cible_id) : { error: null };
    if (u1 || u2) {
      // Retour à l'état de départ : on ne laisse pas un échange fait à moitié
      if (!u1) await supabaseAdmin.from("shifts").update({ employe_id: e.demandeur_id }).eq("id", e.shift_id);
      await supabaseAdmin.from("echanges_shifts").update({ statut: "accepte", decide_par_nom: null, decide_le: null }).eq("id", e.id);
      return erreur("L'échange n'a pas pu être appliqué. Rien n'a changé.", 500);
    }
    await supabaseAdmin.from("journal_activite").insert({ etablissement_id: e.etablissement_id, acteur_id: a.userId, acteur_nom: a.nom, domaine: "planning", action: "echange_valide", employe_id: e.demandeur_id,
      detail: { avec: nomComplet(f2), service: { date: s!.date, debut: s!.heure_debut, fin: s!.heure_fin }, retour: r ? { date: r.date, debut: r.heure_debut, fin: r.heure_fin } : null } });
    await prevenir([e.demandeur_id], "Échange validé", r ? `Tu travailles maintenant le ${phraseService(r)}, à la place du ${phraseService(s!)}.` : `Ton ${quoi} est repris par ${prenomCible}.`, "/mon-planning");
    await prevenir([e.cible_id], "Échange validé", r ? `Tu travailles maintenant le ${phraseService(s!)}, à la place du ${phraseService(r)}.` : `Tu reprends le ${quoi} de ${prenomDemandeur}.`, "/mon-planning");
    return NextResponse.json({ ok: true });
  }

  return erreur("Action inconnue");
}
