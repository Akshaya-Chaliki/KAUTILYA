/// <reference types="vitest" />
import path from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "welcome-static-route",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === "/welcome" || req.url === "/welcome/") {
            req.url = "/welcome/index.html";
          }
          next();
        });
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.url === "/welcome" || req.url === "/welcome/") {
            req.url = "/welcome/index.html";
          }
          next();
        });
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      "/api": {
        target: process.env.KAUTILYA_DEV_API || "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  test: {
    testTimeout: 20000,
    maxWorkers: 2,
    minWorkers: 1,
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react/") || id.includes("node_modules/react-dom/") || id.includes("node_modules/scheduler/")) return "react-vendor";
          if (id.includes("node_modules/motion") || id.includes("node_modules/framer-motion")) return "animation";
          if (id.includes("node_modules/@radix-ui/")) return "accessible-controls";
        },
      },
    },
  },
});
