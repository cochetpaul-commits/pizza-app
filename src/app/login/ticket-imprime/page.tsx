/**
 * Page de retour après une impression sur l'imprimante à tickets (01/12/2026). L'appli Epson rouvre un lien dans
 * Safari une fois le ticket sorti ; si l'on y mettait l'écran de clôture, Safari l'ouvrait sans la session et l'on
 * se croyait déconnecté. Cette page ne demande aucune connexion et ne montre aucune donnée.
 */
export default function TicketImprime() {
  return (
    <main style={{ minHeight: "100vh", background: "#f2ede4", display: "grid", placeItems: "center", padding: 24, fontFamily: "'DM Sans', sans-serif", color: "#1a1a1a" }}>
      <div style={{ background: "#fff", border: "1px solid #ddd6c8", borderRadius: 14, padding: "28px 24px", maxWidth: 420, textAlign: "center" }}>
        <h1 style={{ fontFamily: "Oswald, sans-serif", fontWeight: 700, fontSize: 22, textTransform: "uppercase", margin: "0 0 8px" }}>Ticket envoyé à l&apos;imprimante</h1>
        <p style={{ fontSize: 14, color: "#999", margin: 0, lineHeight: 1.5 }}>Tu peux fermer cette page et revenir dans l&apos;appli : tu y es toujours connecté.</p>
      </div>
    </main>
  );
}
