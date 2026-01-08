import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import type { Request, Response, NextFunction } from "express";
import { createServer as createExpressServer } from "./server/index.js";

// https://vitejs.dev/config/
export default defineConfig(() => {
  const disableHmr =
    process.env.VITE_DISABLE_HMR === "1" || process.env.DISABLE_HMR === "1";
  return {
    server: {
      host: "::",
      port: 8080,
      hmr: disableHmr
        ? false
        : {
            protocol: process.env.VITE_HMR_PROTOCOL || "wss",
            host: process.env.VITE_HMR_HOST || process.env.HOST || undefined,
            clientPort: process.env.VITE_HMR_CLIENT_PORT
              ? Number(process.env.VITE_HMR_CLIENT_PORT)
              : process.env.VITE_HMR_PROTOCOL === "wss"
                ? 443
                : undefined,
            overlay: false,
          },
      fs: {
        allow: [
          "./client",
          "./shared",
          "./server",
          path.resolve(__dirname, "./node_modules"),
          path.resolve(__dirname, "./node_modules/.pnpm"),
          path.resolve(__dirname, "./"),
        ],
        deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**"],
      },
    },
    build: {
      outDir: "dist/spa",
    },
    plugins: [react(), expressPlugin()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./client"),
        "@shared": path.resolve(__dirname, "./shared"),
      },
    },
  };
});

function expressPlugin(): Plugin {
  return {
    name: "express-plugin",
    apply: "serve",
    config() {
      // Ensure this plugin runs early
      return {
        server: {
          middlewareMode: false,
        },
      };
    },
    configureServer(server) {
      const app = createExpressServer();

      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0] || "";

        if (url.startsWith("/api/")) {
          const originalSetHeader = res.setHeader.bind(res);
          const originalEnd = res.end.bind(res);
          let responseEnded = false;

          res.setHeader = function (
            name: string,
            value: string | number | string[],
          ) {
            return originalSetHeader(name, value);
          };

          res.end = function (
            chunkOrCb?: string | Buffer | Uint8Array | (() => void),
            encodingOrCb?: BufferEncoding | (() => void),
            cb?: () => void,
          ) {
            if (!responseEnded) {
              responseEnded = true;
              if (typeof chunkOrCb === "function") {
                return originalEnd(chunkOrCb);
              }
              if (typeof encodingOrCb === "function") {
                return originalEnd(chunkOrCb, encodingOrCb);
              }
              return originalEnd(chunkOrCb, encodingOrCb, cb);
            }
          };

          return app(
            req as unknown as Request,
            res as unknown as Response,
            ((err?: unknown) => {
              if (err) {
                const error =
                  err instanceof Error ? err : new Error(String(err));
                if (!res.headersSent) {
                  (res as unknown as Response)
                    .status(500)
                    .json({ ok: false, error: error.message });
                }
              } else if (!res.headersSent && !responseEnded) {
                console.warn(
                  `   ⚠️  Express didn't handle ${req.method} ${url}, falling through to Vite`,
                );
                next();
              }
            }) as NextFunction,
          );
        }
        next();
      });
    },
  };
}
