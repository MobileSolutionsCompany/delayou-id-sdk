import {defineConfig} from "vite";
import {svelte} from "@sveltejs/vite-plugin-svelte";

export default defineConfig({
    plugins: [svelte()],
    define: {"process.env.NODE_ENV": JSON.stringify("production")},
    build: {lib: {entry: "main.js", formats: ["es"], fileName: () => "app.js"}},
});
