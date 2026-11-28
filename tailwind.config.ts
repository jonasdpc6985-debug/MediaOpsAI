import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#EAF3FC", 100: "#D3E6F8", 200: "#A6CCF1", 500: "#0062C6", 600: "#0057B0", 700: "#004A96" },
        ink: { DEFAULT: "#1D1D1F", soft: "#6E6E73", mute: "#8E8E93" },
        surface: { DEFAULT: "#FFFFFF", alt: "#F5F5F7", line: "#E8E8ED" },
      },
      fontFamily: { sans: ["-apple-system", "BlinkMacSystemFont", "\"SF Pro Text\"", "Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
      boxShadow: { card: "0 1px 2px rgba(0,0,0,0.03), 0 4px 16px rgba(0,0,0,0.04)", pop: "0 12px 40px rgba(0,0,0,0.12)" },
      borderRadius: { xl: "14px", "2xl": "20px" },
    },
  },
  plugins: [],
} satisfies Config;
