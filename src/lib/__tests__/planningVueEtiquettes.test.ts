import { describe, expect, it } from "vitest";
import { SANS_ETIQUETTE, vueEtiquettes } from "@/lib/planning/vueEtiquettes";

type S = { id: string; date: string; heure_debut: string; heure_fin: string; equipe: string; etiquette: string | null };
const s = (id: string, date: string, debut: string, fin: string, equipe: string, etiquette: string | null): S => ({ id, date, heure_debut: debut, heure_fin: fin, equipe, etiquette });
const info = (x: S) => ({ equipe: x.equipe, etiquette: x.etiquette ? { id: x.etiquette, nom: x.etiquette, couleur: "#abcdef" } : null });

describe("vue Étiquettes du planning", () => {
  it("range un service d'après son heure de début : midi avant l'heure du soir, soir à partir d'elle", () => {
    const [bloc] = vueEtiquettes([
      s("a", "2026-12-28", "10:00", "19:00", "Salle", "Bar"),
      s("b", "2026-12-28", "16:00", "23:00", "Salle", "Bar"),
      s("c", "2026-12-28", "15:59", "23:00", "Salle", "Bar"),
    ], info, 16);
    expect(bloc.midi[0].parJour.get("2026-12-28")!.map((x) => x.id)).toEqual(["a", "c"]);
    expect(bloc.soir[0].parJour.get("2026-12-28")!.map((x) => x.id)).toEqual(["b"]);
  });

  it("ne garde que les étiquettes utilisées, en ordre alphabétique, « Sans étiquette » en dernier", () => {
    const [bloc] = vueEtiquettes([
      s("a", "2026-12-28", "09:00", "15:00", "Cuisine", null),
      s("b", "2026-12-28", "09:00", "15:00", "Cuisine", "Plonge"),
      s("c", "2026-12-29", "09:00", "15:00", "Cuisine", "Froid"),
    ], info, 16);
    expect(bloc.midi.map((l) => l.nom)).toEqual(["Froid", "Plonge", SANS_ETIQUETTE]);
    expect(bloc.soir).toEqual([]);
  });

  it("sépare les équipes dans l'ordre demandé, puis par ordre alphabétique", () => {
    const blocs = vueEtiquettes([
      s("a", "2026-12-28", "09:00", "15:00", "Shop", "Vente"),
      s("b", "2026-12-28", "09:00", "15:00", "Salle", "Bar"),
      s("c", "2026-12-28", "09:00", "15:00", "Cuisine", "Froid"),
    ], info, 16, ["Salle"]);
    expect(blocs.map((b) => b.equipe)).toEqual(["Salle", "Cuisine", "Shop"]);
  });

  it("trie les services d'une case par heure de début et compte ceux de la ligne", () => {
    const [bloc] = vueEtiquettes([
      s("tard", "2026-12-28", "11:00", "15:00", "Salle", "Bar"),
      s("tot", "2026-12-28", "09:00", "15:00", "Salle", "Bar"),
      s("autre", "2026-12-30", "09:00", "15:00", "Salle", "Bar"),
    ], info, 16);
    expect(bloc.midi[0].parJour.get("2026-12-28")!.map((x) => x.id)).toEqual(["tot", "tard"]);
    expect(bloc.midi[0].services).toBe(3);
  });

  it("rend une liste vide sans service", () => {
    expect(vueEtiquettes([], info, 16)).toEqual([]);
  });
});
