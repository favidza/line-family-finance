import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const web = fileURLToPath(new URL("./web", import.meta.url));
const outDir = fileURLToPath(new URL("./dist", import.meta.url));

export default defineConfig({
  root: web,
  base: "./",
  plugins: [react()],
  build: {
    outDir,
    emptyOutDir: true,
    target: "es2020",
    rollupOptions: {
      input: {
        index: resolve(web, "index.html"),
        tx: resolve(web, "tx.html"),
        debts: resolve(web, "debts.html"),
        debt: resolve(web, "debt.html"),
        settings: resolve(web, "settings.html"),
        admin: resolve(web, "admin.html"),
        onboarding: resolve(web, "onboarding.html")
      }
    }
  }
});
