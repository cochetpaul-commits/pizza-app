import { NextRequest, NextResponse } from "next/server";

/**
 * Filtre global des routes serveur : refus par défaut sans jeton Supabase
 * valide. Les rôles/établissements restent vérifiés dans chaque route ; ici
 * on garantit seulement qu'un inconnu ne peut rien lire ni écrire.
 *
 * Liste blanche (routes qui portent leur propre garde) :
 *  - /api/version, /api/client-error : sans données
 *  - /api/widget/ca : jeton WIDGET_TOKEN vérifié dans la route
 *  - /api/cron/*, GET /api/pennylane/sync, GET /api/meteo?action=fetch :
 *    tâches planifiées, protégées par CRON_SECRET (lib/cronAuth.ts)
 *  - GET et POST /api/public/reservations (ce chemin exact, rien d'autre sous /api/public) : la réservation en
 *    ligne du site, sans connexion. La route se garde seule : fermée tant que le réglage « ouvert » du cahier
 *    n'est pas activé, elle ne rend que des horaires libres et n'accepte qu'une demande contrôlée.
 *  - GET et POST /api/public/reservations/suivi (ce chemin exact) : le suivi d'une réservation par le client,
 *    sans connexion. La route se garde seule : elle ne répond qu'à qui tient le jeton secret reçu par e-mail,
 *    ne rend que sa réservation (prénom, date, heure, personnes, état) et ne permet que de l'annuler ou de la
 *    reconfirmer ; les essais sont comptés par adresse de connexion.
 *  - POST /api/public/appels (ce chemin exact) : les appels du restaurant envoyés par Ubefone, sans connexion. La
 *    route se garde seule : code secret dans l'adresse (la base n'en a que l'empreinte), écriture seule, aucune donnée rendue.
 */
const PUBLIC_EXACT = new Set(["/api/version", "/api/client-error"]);

function isPublic(req: NextRequest): boolean {
  const { pathname, searchParams } = req.nextUrl;
  if (PUBLIC_EXACT.has(pathname)) return true;
  if (pathname.startsWith("/api/cron/")) return true;
  // Widget d'accueil iPhone : jeton WIDGET_TOKEN vérifié dans la route
  if (req.method === "GET" && pathname === "/api/widget/ca") return true;
  // Réservation en ligne du site : fermée par défaut, voir la route
  if ((req.method === "GET" || req.method === "POST") && pathname === "/api/public/reservations") return true;
  // Suivi d'une réservation par le client : jeton secret vérifié dans la route
  if ((req.method === "GET" || req.method === "POST") && pathname === "/api/public/reservations/suivi") return true;
  // Appels du restaurant envoyés par Ubefone : code secret vérifié dans la route
  if (req.method === "POST" && pathname === "/api/public/appels") return true;
  if (req.method === "GET" && pathname === "/api/pennylane/sync") return true;
  if (req.method === "GET" && pathname === "/api/meteo" && searchParams.get("action") === "fetch") return true;
  return false;
}

// Cache court des jetons validés : évite un aller-retour Auth par requête
// quand une page enchaîne plusieurs appels API.
const TTL_MS = 60_000;
const valides = new Map<string, number>();

async function tokenValide(token: string): Promise<boolean> {
  const now = Date.now();
  const exp = valides.get(token);
  if (exp && exp > now) return true;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return false;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) return false;
    if (valides.size > 500) valides.clear();
    valides.set(token, now + TTL_MS);
    return true;
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  if (isPublic(req)) return NextResponse.next();

  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token || !(await tokenValide(token))) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
