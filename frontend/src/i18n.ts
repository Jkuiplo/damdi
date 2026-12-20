import i18next from "i18next";
import { runtimeConfig } from "./lib/runtimeConfig";

const files = import.meta.glob<Record<string, string>>("./locales/*.json", { eager: true, import: "default" });
export const catalogs = Object.fromEntries(Object.entries(files).map(([path, strings]) =>
  [path.split("/").pop()!.replace(".json", ""), strings]));
export const languages = () => runtimeConfig().supportedLanguages.split(",").map(s => s.trim()).filter(s => catalogs[s]);
export const preference = "damdi.language";

export function pickLanguage(saved: string | null, browser: readonly string[], supported: string[], fallback: string) {
  return [saved, ...browser].map(code => code?.toLowerCase().split("-")[0])
    .find(code => code && supported.includes(code)) ?? fallback;
}

export function initLanguage(code: string) {
  void i18next.init({
    lng: code, fallbackLng: [runtimeConfig().defaultLanguage, "ru", "en"],
    resources: Object.fromEntries(Object.entries(catalogs).map(([lang, translation]) => [lang, { translation }])),
    keySeparator: false, nsSeparator: false, returnEmptyString: false, initAsync: false,
    interpolation: { escapeValue: false, skipOnVariables: true },
  });
  if (typeof document !== "undefined") document.documentElement.lang = code;
}

export const language = () => i18next.language || "en";
export function tr(message: string, values: Record<string, unknown> = {}): string {
  if (!i18next.isInitialized) initLanguage("en");
  const params = Object.fromEntries(Object.entries(values).map(([key, value]) =>
    [key, typeof value === "number" ? value.toLocaleString(language()) : value ?? ""]));
  return i18next.t(message, { ...params, defaultValue: message });
}

export function missingKeys(reference: Record<string, string>, target: Record<string, string>) {
  return Object.keys(reference).filter(key => !target[key]?.trim());
}

export function changeLanguage(code: string) {
  if (!languages().includes(code) || code === language()) return;
  localStorage.setItem(preference, code);
  // Rebuild module-level navigation, chart and status labels and clear localized query results.
  window.location.reload();
}

export function roleName(role: string) {
  const names: Record<string, string> = {
    ADMIN: tr("Admin"), CUSTOMER: tr("Customer"), COURIER: tr("Courier"),
    RESTAURANT_OWNER: tr("Restaurant owner"), RESTAURANT_STAFF: tr("Restaurant staff"), SYSTEM: tr("System"),
  };
  return language() === "en" ? role.replace("_", " ").toLowerCase() : names[role] ?? role;
}

export const decimal = (value: number) => value.toLocaleString(language(), {
  minimumFractionDigits: 1, maximumFractionDigits: 1,
});

export function cityName() {
  const city = runtimeConfig().city;
  return city === "Astana" && ["ru", "kk"].includes(language()) ? "Астана" : city;
}
