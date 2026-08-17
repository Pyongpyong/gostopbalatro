import { defineConfig } from "vite";
import { jokerDataPlugin } from "./vite-plugins/jokerDataPlugin";

export default defineConfig({
  root: ".",
  server: {
    port: 5173,
  },
  plugins: [jokerDataPlugin()],
});
