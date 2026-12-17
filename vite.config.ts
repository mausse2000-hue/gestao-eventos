import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// O site publicado fica na pasta docs/ (GitHub Pages: branch main, pasta /docs).
export default defineConfig({
  root: "app",
  base: "./",
  plugins: [react(), viteSingleFile()],
  build: { outDir: "../docs", emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  test: { root: ".", include: ["tests/**/*.test.ts"], environment: "node" },
});
