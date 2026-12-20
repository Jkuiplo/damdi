import { initTheme } from "./lib/theme";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "./auth/AuthContext";
import { CartProvider } from "./cart/CartContext";
import { APP_NAME } from "./config";
import { loadRuntimeConfig, runtimeConfig } from "./lib/runtimeConfig";
import { initLanguage, languages, pickLanguage, preference } from "./i18n";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 2_000 },
  },
});

initTheme();
document.title = APP_NAME;

// Load /config.json (map provider etc.) before the first render.
loadRuntimeConfig().then(async () => {
  initLanguage(pickLanguage(localStorage.getItem(preference), navigator.languages, languages(), runtimeConfig().defaultLanguage));
  const { router } = await import("./router");
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <CartProvider>
            <RouterProvider router={router} />
          </CartProvider>
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
});
