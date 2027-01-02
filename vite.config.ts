import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import {
  isAllowedPublicImageUrl,
  serverFetchImageAsDataUrl,
} from "./lib/publicImageProxy";
import { createClient } from "@supabase/supabase-js";
import { handleDevIntegrationsRequest } from "./lib/devIntegrationsApi";
import { handleDevStorePaymentRequest } from "./lib/devStorePaymentApi";
import { handleDevTrackingPaymentRequest } from "./lib/devTrackingPaymentApi";
import { handleDevTrackingOrderRequest } from "./lib/devTrackingOrderApi";

/**
 * Dev / preview: Homepage config API proxy for Supabase access.
 */
function devHomepageConfigPlugin(): Plugin {
  const setup = (middlewares: { use: (fn: unknown) => void }, mode: string) => {
    const env = loadEnv(mode, process.cwd(), "");
    const supabaseUrl = env.VITE_SUPABASE_URL;
    const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
      console.warn("[devHomepageConfigPlugin] Missing Supabase env vars");
      return;
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    middlewares.use(
      async (
        req: { url?: string; method?: string; on?: (event: string, handler: (data: Buffer) => void) => void },
        res: {
          statusCode: number;
          setHeader: (k: string, v: string) => void;
          end: (b: string) => void;
          writeHead: (code: number, headers: Record<string, string>) => void;
        },
        next: () => void
      ) => {
        const path = req.url?.split("?")[0] || "";
        if (!path.startsWith("/api/homepage-config")) {
          return next();
        }

        // Enable CORS
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");

        if (req.method === "OPTIONS") {
          res.statusCode = 200;
          res.end("");
          return;
        }

        try {
          let body = "";
          if (req.on) {
            await new Promise<void>((resolve) => {
              req.on!("data", (chunk: Buffer) => {
                body += chunk.toString();
              });
              req.on!("end", () => resolve());
            });
          }

          const params = body ? JSON.parse(body) : {};
          const { action, storeId, configId, layout, themeSettings } = params;

          let result: any;

          if (action === "get") {
            const { data, error } = await supabase
              .from("store_homepage_configs")
              .select("*")
              .eq("store_id", storeId)
              .single();

            if (error?.code === "PGRST116") {
              result = { data: null };
            } else if (error) {
              throw new Error(error.message);
            } else {
              result = { data };
            }
          } else if (action === "create") {
            const { data, error } = await supabase
              .from("store_homepage_configs")
              .insert({
                store_id: storeId,
                layout,
                theme_settings: themeSettings,
              })
              .select()
              .single();

            if (error) throw new Error(error.message);
            result = { data };
          } else if (action === "update") {
            const { data, error } = await supabase
              .from("store_homepage_configs")
              .update({
                layout,
                theme_settings: themeSettings,
                updated_at: new Date().toISOString(),
              })
              .eq("id", configId)
              .select()
              .single();

            if (error) throw new Error(error.message);
            result = { data };
          } else if (req.method === "DELETE") {
            const { error } = await supabase
              .from("store_homepage_configs")
              .delete()
              .eq("id", configId);

            if (error) throw new Error(error.message);
            result = { success: true };
          } else {
            res.statusCode = 405;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Method not allowed" }));
            return;
          }

          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(result));
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: msg }));
        }
      }
    );
  };

  return {
    name: "dev-homepage-config",
    configureServer(server) {
      setup(server.middlewares, server.config.mode);
    },
    configurePreviewServer(server) {
      setup(server.middlewares, server.config.mode);
    },
  };
}

/**
 * Dev / preview: same-origin `/api/fetch-public-image` as production (Vercel/Netlify).
 * Without this, Vite falls through to index.html and JSON.parse throws on "<!DOCTYPE ...".
 */
function devFetchPublicImagePlugin(): Plugin {
  const setup = (middlewares: { use: (fn: unknown) => void }, mode: string) => {
    const env = loadEnv(mode, process.cwd(), "");
    if (!process.env.R2_PUBLIC_BASE_URL && env.VITE_R2_PUBLIC_BASE_URL) {
      process.env.R2_PUBLIC_BASE_URL = env.VITE_R2_PUBLIC_BASE_URL;
    }

    middlewares.use(
      async (
        req: { url?: string },
        res: {
          statusCode: number;
          setHeader: (k: string, v: string) => void;
          end: (b: string) => void;
        },
        next: () => void
      ) => {
        const path = req.url?.split("?")[0] || "";
        if (path !== "/api/fetch-public-image") {
          return next();
        }
        try {
          const full = new URL(req.url || "", "http://localhost");
          const imageUrl = full.searchParams.get("url");
          if (!imageUrl) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Missing url" }));
            return;
          }
          if (!isAllowedPublicImageUrl(imageUrl)) {
            res.statusCode = 403;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "URL not allowed" }));
            return;
          }
          const dataUrl = await serverFetchImageAsDataUrl(imageUrl);
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ dataUrl }));
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          res.statusCode = 502;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: msg }));
        }
      }
    );
  };

  return {
    name: "dev-fetch-public-image",
    configureServer(server) {
      setup(server.middlewares, server.config.mode);
    },
    configurePreviewServer(server) {
      setup(server.middlewares, server.config.mode);
    },
  };
}

/**
 * Dev / preview: same-origin `/api/integrations/*` for Shiprocket connect + AWB creation.
 */
function devIntegrationsApiPlugin(): Plugin {
  const setup = (middlewares: { use: (fn: unknown) => void }, mode: string) => {
    const env = loadEnv(mode, process.cwd(), "");
    const supabaseUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
    const supabaseKey = env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      console.warn(
        "[devIntegrationsApiPlugin] Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY — Shiprocket API disabled in dev"
      );
      return;
    }

    middlewares.use(
      async (
        req: {
          url?: string;
          method?: string;
          headers?: { authorization?: string };
          on?: (event: string, handler: (data: Buffer) => void) => void;
        },
        res: {
          statusCode: number;
          setHeader: (k: string, v: string) => void;
          end: (b: string) => void;
        },
        next: () => void
      ) => {
        const path = req.url?.split("?")[0] || "";
        const isIntegrations = path.startsWith("/api/integrations");
        const isStorePayments = path.startsWith("/api/store-payments");
        const isTrackingPayment = path.startsWith("/api/tracking-payment");
        const isTrackingOrder = path.startsWith("/api/tracking-order");
        if (!isIntegrations && !isStorePayments && !isTrackingPayment && !isTrackingOrder) {
          return next();
        }

        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        res.setHeader(
          "Access-Control-Allow-Headers",
          "Content-Type, Authorization"
        );

        if (req.method === "OPTIONS") {
          res.statusCode = 200;
          res.end("");
          return;
        }

        try {
          let rawBody = "";
          if (req.on && req.method !== "GET") {
            await new Promise<void>((resolve) => {
              req.on!("data", (chunk: Buffer) => {
                rawBody += chunk.toString();
              });
              req.on!("end", () => resolve());
            });
          }

          const body = rawBody ? JSON.parse(rawBody) : {};
          const requestUrl = new URL(req.url || "/", "http://localhost");
          const result = isTrackingOrder
            ? await handleDevTrackingOrderRequest(
                req.method || "GET",
                requestUrl.searchParams,
                { supabaseUrl, supabaseServiceKey: supabaseKey }
              )
            : isTrackingPayment
            ? await handleDevTrackingPaymentRequest(
                req.method || "GET",
                requestUrl.searchParams,
                { supabaseUrl, supabaseServiceKey: supabaseKey }
              )
            : isStorePayments
            ? await handleDevStorePaymentRequest(
                req.method || "POST",
                path,
                body,
                { supabaseUrl, supabaseServiceKey: supabaseKey }
              )
            : await handleDevIntegrationsRequest(
                req.method || "GET",
                path,
                req.headers?.authorization,
                body,
                { supabaseUrl, supabaseServiceKey: supabaseKey }
              );

          res.statusCode = result.status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(result.body));
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: msg }));
        }
      }
    );
  };

  return {
    name: "dev-integrations-api",
    configureServer(server) {
      setup(server.middlewares, server.config.mode);
    },
    configurePreviewServer(server) {
      setup(server.middlewares, server.config.mode);
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    {
      name: 'isolated-seller-entry',
      enforce: 'pre',
      resolveId(source, importer) {
        if (process.env.VERCEL_ENV !== 'preview' || process.env.VITE_CS_BUSINESS_STAGE !== '1') return
        if (source === '@capacitor/filesystem' && importer?.includes('/src/') &&
            !importer.includes('/node_modules/') && !importer.endsWith('/ownership/filesystem.mjs')) {
          return process.cwd() + '/src/ownership/filesystem.mjs'
        }
      },
      transformIndexHtml: { order:'pre', handler(html) {
        return process.env.VERCEL_ENV==='preview' && process.env.VITE_CS_BUSINESS_STAGE==='1'
          ? html.replace('src="/src/main.tsx"', 'src="/src/sellerStage.tsx"') : html
      } }
    },
    react(),
    devHomepageConfigPlugin(),
    devFetchPublicImagePlugin(),
    devIntegrationsApiPlugin(),
  ],
  build: {
    // Optimize bundle size for better ASO metrics
    target: "esnext",
    minify: "terser",
    terserOptions: {
      compress: {
        drop_console: true,
        drop_debugger: true,
      },
    },
    rollupOptions: {
      // Standalone local file viewer only in preview builds. No app session or seller APIs.
      input: process.env.VERCEL_ENV === "preview" ? ["index.html", "demo.html", "blush-preview.html", "ownership.html"] : ["index.html", "demo.html"],
      output: {
        manualChunks: {
          // Optimize code splitting for faster load times (ASO factor)
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          "ui-vendor": ["react-icons", "@mui/material"],
          "dnd-vendor": ["@hello-pangea/dnd"],
        },
      },
    },
    // Preload critical assets
    assetsInlineLimit: 4096,
    reportCompressedSize: true,
  },
  server: {
    // Better development experience
    open: "/",
    strictPort: false,
  },
  // Optimize performance metrics
  define: {
    "import.meta.env.OWNERSHIP_PREVIEW": JSON.stringify(process.env.VERCEL_ENV === "preview"),
    "import.meta.env.BLUSH_LOCAL_REVIEW": JSON.stringify(process.env.VERCEL_ENV === "preview"),
    "process.env.NODE_ENV": '"production"',
  },
});
