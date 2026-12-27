import { defineConfig, normalizePath } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

export default defineConfig({
  base: "./",
  plugins: [
    viteStaticCopy({
      targets: [
        {
          src: normalizePath("node_modules/@arcgis/core/assets/**/*"),
          dest: "arcgis-assets",
          rename: { stripBase: 4 },
        },
      ],
    }),
  ],
  optimizeDeps: {
    exclude: ["@arcgis/core"],
  },
  build: {
    chunkSizeWarningLimit: 8000,
  },
});
