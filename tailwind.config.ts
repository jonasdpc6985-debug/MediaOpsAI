import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#EAF3FC", 100: "#D3E6F8", 200: "#A6CCF1", 500: "#0062C6", 600: "#0057B0", 700: "#004A96" },
        ink: { DEFAULT: "#1F2933", soft: "#52606D", mute: "#8A94A0" },
        surface: { DEFAULT: "#FFFFFF", alt: "#F5F7FA", line: "#E4E8EE" },
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
      boxShadow: { card: "0 1px 2px rgba(16,24,40,0.04), 0 1px 3px rgba(16,24,40,0.06)" },
      borderRadius: { xl: "10px" },
    },
  },
  plugins: [],
} satisfies Config;
