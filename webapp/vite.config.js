import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const server = "http://127.0.0.1:8080";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": server,
      "/think": server,
      "/reflect": server,
      "/dream": server,
      "/env.js": server,
      "/health": server,
    },
  },
});
