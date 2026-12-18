import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getProviderPublicInfo } from "../shared/providerInfo.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, rootDir, "");
  const initialProvider = getProviderPublicInfo(
    env.VITE_LLM_PROVIDER || env.LLM_PROVIDER
  );

  return {
    root: __dirname,
    plugins: [react(), tailwindcss()],
    define: {
      __INITIAL_PROVIDER__: JSON.stringify(initialProvider),
    },
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: `http://localhost:${env.PORT || "3001"}`,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: path.resolve(__dirname, "dist"),
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return undefined;
            if (
              /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(
                id
              )
            ) {
              return "react-vendor";
            }
            if (
              /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/.test(
                id
              )
            ) {
              return "motion-vendor";
            }
            if (/node_modules[\\/]zod[\\/]/.test(id)) {
              return "zod-vendor";
            }
            if (/node_modules[\\/]lucide-react[\\/]/.test(id)) {
              return "lucide-vendor";
            }
            return undefined;
          },
        },
      },
    },
  };
});
