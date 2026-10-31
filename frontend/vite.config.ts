import netlifyReactRouter from "@netlify/vite-plugin-react-router";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { codeInspectorPlugin } from "code-inspector-plugin";
import { defineConfig } from "vite";

export default defineConfig({
    plugins: [
        tailwindcss(),
        reactRouter(),
        netlifyReactRouter(),
        codeInspectorPlugin({
            bundler: "vite",
            importClient: "file",
        }),
    ],
    server: {
        proxy: {
            "/auth": {
                target: process.env.BACKEND_URL || "http://localhost:4000",
                changeOrigin: true,
                configure: (proxy) => {
                    proxy.on("proxyRes", (proxyResponse, request) => {
                        if (request.headers.origin) {
                            proxyResponse.headers["access-control-allow-origin"] =
                                request.headers.origin;
                            proxyResponse.headers["access-control-allow-credentials"] = "true";
                        }
                    });
                },
            },
            "/api": {
                target: process.env.BACKEND_URL || "http://localhost:4000",
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/api/, ""),
            },
        },
    },
    resolve: {
        tsconfigPaths: true,
    },
});
