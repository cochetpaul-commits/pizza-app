import { redirect } from "next/navigation";

/** Ancien écran (lisait les présences Combo) : la masse salariale vit dans Analyse depuis le 20/12/2026. */
export default function Page() {
  redirect("/analyse/masse-salariale");
}
