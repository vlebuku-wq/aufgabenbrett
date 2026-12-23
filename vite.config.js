import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" damit die Seite auch unter https://NAME.github.io/REPO/ funktioniert.
// Zwei Seiten: WG-Life (index.html) und der Watcher (watcher/index.html).
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: { rollupOptions: { input: { app: "index.html", watcher: "watcher/index.html" } } },
});
