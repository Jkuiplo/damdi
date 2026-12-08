import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In `npm run dev` the Vite server plays the gateway's role: /api paths go to the
// service that owns them (same split as deploy/compose/gateway/routes.inc.template). In Docker,
// nginx does this and the SPA is served as static files.
const restaurant = process.env.RESTAURANT_URL ?? "http://localhost:8101";
const order = process.env.ORDER_URL ?? "http://localhost:8102";
const courier = process.env.COURIER_URL ?? "http://localhost:8103";
const storage = process.env.STORAGE_URL ?? "http://localhost:9000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // maplibre-gl alone is ~1.1 MB minified (~300 KB gzipped); that is expected for a map app.
    chunkSizeWarningLimit: 1300,
  },
  server: {
    port: 5173,
    proxy: {
      "/api/restaurants": restaurant,
      "/api/auth": order,
      "/api/orders": order,
      "/api/analytics": order,
      "/api/admin": order,
      "/api/couriers": courier,
      "/api/deliveries": courier,
      "/api/routes": courier,
      "/api/geocode": courier,
      // presigned photo URLs are signed for the in-Docker host name, so send exactly that Host
      "/raw-uploads": { target: storage, headers: { host: "minio:9000" } },
    },
  },
});
