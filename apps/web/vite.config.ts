import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the API runs on :4000. Proxying /api keeps everything same-origin,
// so the session cookie and the server's CSRF (Origin) check work without extra setup.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://localhost:4000", changeOrigin: false } },
  },
  build: { outDir: "dist", sourcemap: true },
});
