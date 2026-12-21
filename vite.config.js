import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      stream: path.resolve(__dirname, "src/lib/nodeShims/stream.js"),
      util: path.resolve(__dirname, "src/lib/nodeShims/util.js"),
      crypto: path.resolve(__dirname, "src/lib/nodeShims/crypto.js"),
      url: path.resolve(__dirname, "src/lib/nodeShims/url.js"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom"],
          "vendor-supabase": ["@supabase/supabase-js"],
          "vendor-icons": ["lucide-react"],
        },
      },
    },
  },
});
