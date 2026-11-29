import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "MediaOps AI — Central Inteligente de Mídia Paga", description: "Copiloto operacional de mídia paga" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
