import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: "#080C14",
          900: "#0F1624",
          850: "#131B2C",
          800: "#162033",
          700: "#243149",
        },
        chrome: {
          100: "#F1F5F9",
          200: "#CBD5E1",
          300: "#B6C4D8",
          400: "#8A9BB3",
          500: "#6B7C93",
          600: "#243149",
        },
        accent: {
          DEFAULT: "#22D3EE",
          hover: "#06B6D4",
          dark: "#0891B2",
        },
        crimson: {
          300: "#FCA5A5",
          400: "#F87171",
          500: "#EF4444",
          600: "#DC2626",
          700: "#B91C1C",
        },
        risk: {
          high: "#EF4444",
          medium: "#F59E0B",
          low: "#10B981",
        },
      },
      borderRadius: {
        card: "16px",
        control: "11px",
      },
      boxShadow: {
        laser: "0 0 24px -6px rgba(239, 68, 68, 0.45)",
        cyan: "0 0 24px -6px rgba(34, 211, 238, 0.4)",
      },
      fontFamily: {
        sans: [
          "Inter",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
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
