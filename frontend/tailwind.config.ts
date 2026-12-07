import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ledger: {
          bg: "var(--bg)",
          surface: "var(--surface)",
          raised: "var(--raised)",
          overlay: "var(--overlay)",
        },
        ink: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          tertiary: "var(--text-tertiary)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          pressed: "var(--accent-pressed)",
          subtle: "var(--accent-subtle)",
        },
        semantic: {
          critical: "var(--critical)",
          high: "var(--high)",
          medium: "var(--medium)",
          success: "var(--success)",
          info: "var(--info)",
        },
        victim: {
          1: "var(--victim-1)",
          2: "var(--victim-2)",
          3: "var(--victim-3)",
          4: "var(--victim-4)",
          5: "var(--victim-5)",
        },
        /* Legacy aliases kept so existing utility classes map to the new system */
        obsidian: {
          950: "var(--bg)",
          900: "var(--surface)",
          850: "var(--raised)",
          800: "var(--raised)",
          700: "var(--overlay)",
        },
        chrome: {
          100: "var(--text-primary)",
          200: "var(--text-primary)",
          300: "var(--text-secondary)",
          400: "var(--text-tertiary)",
          500: "var(--text-tertiary)",
          600: "var(--border-strong)",
        },
        risk: {
          high: "var(--critical)",
          medium: "var(--high)",
          low: "var(--success)",
        },
      },
      borderRadius: {
        sm: "6px",
        md: "6px",
        lg: "6px",
        control: "6px",
        card: "6px",
      },
      fontFamily: {
        sans: [
          "Inter",
          "Noto Sans Devanagari",
          "Noto Sans Telugu",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Consolas",
          "monospace",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
