import type { Config } from "tailwindcss";

/**
 * Visual v2 — modo escuro com destaque roxo (referência: canvas "Media Ops AI — Telas da Interface").
 * Os tons semânticos (red/amber/emerald/violet) foram remapeados para fundos escuros:
 * 50/100/200 = fundos e bordas tingidos, 500 = cor pura (pontos/indicadores), 600–900 = texto claro legível.
 */
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#221A45", 100: "#2A2153", 200: "#3A2B78", 300: "#8A63FF", 400: "#9B7BFF", 500: "#7444F0", 600: "#6633E6", 700: "#C4B5FD" },
        ink: { DEFAULT: "#E7ECF7", strong: "#FFFFFF", soft: "#A3B0CB", mute: "#8D9BB8" },
        surface: { DEFAULT: "#111A30", alt: "#151F38", deep: "#0E1629", hover: "#1B2747", line: "#1E2A47", page: "#0A0F1E", side: "#0C1326", head: "#0B1124" },
        red: { 50: "#3A1519", 100: "#4A1D22", 200: "#5E252B", 500: "#FF7A7A", 600: "#FF9A9A", 700: "#FF9A9A", 800: "#FFB3B3", 900: "#FFC7C7" },
        amber: { 50: "#33270C", 100: "#45350F", 200: "#5A4514", 400: "#FCD267", 500: "#FCD267", 600: "#FCD267", 700: "#FCD267", 800: "#FCD267", 900: "#FDE19A" },
        emerald: { 50: "#0F2E26", 100: "#143D32", 200: "#1A4D40", 500: "#5EE6B0", 600: "#5EE6B0", 700: "#5EE6B0", 800: "#8EF0C9", 900: "#B5F6DC" },
        violet: { 50: "#221A45", 100: "#2E2360", 700: "#C4B5FD" },
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "\"Segoe UI\"", "sans-serif"],
        display: ["\"Space Grotesk\"", "Inter", "ui-sans-serif", "sans-serif"],
      },
      boxShadow: { card: "none", pop: "0 16px 48px rgba(0,0,0,0.45)" },
      borderRadius: { xl: "12px", "2xl": "16px" },
    },
  },
  plugins: [],
} satisfies Config;
