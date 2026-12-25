import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { permissionRefusee } from "@/lib/permissionServeur";
import { montantsAutorises } from "@/lib/montantsServeur";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

const TABLE_MAP: Record<string, string> = {
  cuisine: "kitchen_recipes",
  pizza: "kitchen_recipes",
  cocktail: "kitchen_recipes",
  empatement: "recipes",
};

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  // Changer un prix de vente (25/12/2026) : droit de modifier les fiches et de voir les montants, jamais la tablette.
  const refus = await permissionRefusee(req, "operations.edit_recettes");
  if (refus) return refus;
  if (!(await montantsAutorises(req))) return NextResponse.json({ error: "Réservé aux responsables" }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const { sell_price, recipe_type } = body as { sell_price: number | null; recipe_type: string };

  const table = TABLE_MAP[recipe_type];
  if (!table) return NextResponse.json({ error: "Type invalide" }, { status: 400 });
  if (sell_price !== null && !(typeof sell_price === "number" && Number.isFinite(sell_price) && sell_price >= 0)) return NextResponse.json({ error: "Prix invalide" }, { status: 400 });

  const { error } = await supabaseAdmin.from(table).update({ sell_price }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
