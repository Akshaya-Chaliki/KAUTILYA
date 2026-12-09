import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  // dark: utilities follow the in-app theme toggle (data-theme / .dark), not the OS setting
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        paper: "var(--paper)",
        surface: {
          DEFAULT: "var(--surface)",
          subtle: "var(--surface-subtle)",
          float: "var(--surface-float)",
        },
        ink: {
          DEFAULT: "var(--ink)",
          muted: "var(--ink-muted)",
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          tertiary: "var(--text-tertiary)",
        },
        hairline: {
          DEFAULT: "var(--hairline)",
          strong: "var(--hairline-strong)",
        },
        violet: {
          DEFAULT: "var(--violet)",
          hover: "var(--violet-hover)",
          pressed: "var(--violet-pressed)",
          tint: "var(--violet-tint)",
          fg: "var(--on-violet)",
        },
        critical: {
          DEFAULT: "var(--critical-text)",
          fg: "var(--critical-text)",
          tint: "var(--critical-tint)",
          rule: "var(--critical-rule)",
        },
        high: {
          DEFAULT: "var(--high-text)",
          fg: "var(--high-text)",
          tint: "var(--high-tint)",
          rule: "var(--high-rule)",
        },
        verified: {
          DEFAULT: "var(--verified-text)",
          fg: "var(--verified-text)",
          tint: "var(--verified-tint)",
          rule: "var(--verified-rule)",
        },
        gate: {
          DEFAULT: "var(--gate-text)",
          fg: "var(--gate-text)",
          tint: "var(--gate-tint)",
          rule: "var(--gate-rule)",
        },
        info: {
          DEFAULT: "var(--info-text)",
          fg: "var(--info-text)",
          tint: "var(--info-tint)",
          rule: "var(--info-rule)",
        },
        /* Compatibility aliases */
        ledger: {
          bg: "var(--bg)",
          surface: "var(--surface)",
          raised: "var(--raised)",
          overlay: "var(--overlay)",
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
      fontSize: {
        meta: ["11px", { lineHeight: "16px" }],
        label: ["12px", { lineHeight: "16px" }],
        body: ["13px", { lineHeight: "20px" }],
        section: ["15px", { lineHeight: "22px" }],
        title: ["20px", { lineHeight: "28px" }],
        kpi: ["28px", { lineHeight: "32px" }],
      },
      borderRadius: {
        input: "var(--r-input)",
        panel: "var(--r-panel)",
        float: "var(--r-float)",
        sm: "4px",
        md: "6px",
        lg: "10px",
        control: "4px",
        card: "6px",
      },
      boxShadow: {
        float: "var(--shadow-float)",
      },
      height: {
        row: "var(--row-h)",
        btn: "var(--btn-h)",
        "btn-lg": "var(--btn-primary-h)",
      },
      minHeight: {
        row: "var(--row-h)",
        btn: "var(--btn-h)",
      },
      transitionTimingFunction: {
        out: "var(--ease-out)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
      },
    },
  },
  plugins: [],
};

export default config;