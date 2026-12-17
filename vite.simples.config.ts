import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Versão simples (alternativa): publicada em docs/simples/.
export default defineConfig({
  root: "simples",
  base: "./",
  plugins: [react(), viteSingleFile()],
  build: { outDir: "../docs/simples", emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
