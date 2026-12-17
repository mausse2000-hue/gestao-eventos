import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Versão simples (principal): publicada na raiz de docs/ (GitHub Pages: main, /docs).
export default defineConfig({
  root: "simples",
  base: "./",
  plugins: [react(), viteSingleFile()],
  build: { outDir: "../docs", emptyOutDir: false, chunkSizeWarningLimit: 4000 },
});
