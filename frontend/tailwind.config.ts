import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: {
          950: "#0B0F17",
          900: "#121826",
          850: "#161D2E",
          800: "#1A2233",
          700: "#263045",
        },
        chrome: {
          100: "#E8EEF7",
          200: "#CBD5E1",
          300: "#9FB0C8",
          400: "#8395AE",
          500: "#6B7C93",
          600: "#263045",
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
        control: "12px",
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
