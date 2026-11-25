import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#061021",
          900: "#0B1D3A",
          800: "#11284D",
          700: "#1A3764",
        },
        teal: {
          400: "#2CE5BF",
          500: "#1ABC9C",
          600: "#149B80",
        },
        gold: {
          400: "#F7DC6F",
          500: "#F1C40F",
          600: "#D4AC0D",
        },
        risk: {
          high: "#E74C3C",
          medium: "#F39C12",
          low: "#2ECC71",
        },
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
