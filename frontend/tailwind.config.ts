import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: "#050608",
          900: "#0A0C10",
          850: "#0E1117",
          800: "#131720",
          700: "#1E2430",
        },
        chrome: {
          100: "#F4F7FB",
          200: "#E2E8F0",
          300: "#CBD5E1",
          400: "#94A3B8",
          500: "#64748B",
          600: "#3E4758",
        },
        crimson: {
          300: "#FF6B81",
          400: "#FF3B5C",
          500: "#FF1E42",
          600: "#D90429",
          700: "#9B0A22",
        },
        risk: {
          high: "#FF1E42",
          medium: "#F59E0B",
          low: "#10B981",
        },
      },
      boxShadow: {
        laser: "0 0 20px rgba(255, 30, 66, 0.28)",
        chrome: "inset 0 1px 0 rgba(226, 232, 240, 0.08)",
      },
      fontFamily: {
        sans: [
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
