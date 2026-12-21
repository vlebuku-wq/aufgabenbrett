import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" damit die Seite auch unter https://NAME.github.io/REPO/ funktioniert
export default defineConfig({ plugins: [react()], base: "./" });
