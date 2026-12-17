import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// Versão completa (antiga): publicada em docs/completo/.
export default defineConfig({
  root: "app",
  base: "./",
  plugins: [react(), viteSingleFile()],
  build: { outDir: "../docs/completo", emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  test: { root: ".", include: ["tests/**/*.test.ts"], environment: "node" },
});
