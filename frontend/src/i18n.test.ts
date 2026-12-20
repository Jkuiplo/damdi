import { expect, it } from "vitest";
import { catalogs, initLanguage, missingKeys, pickLanguage, tr } from "./i18n";

it("uses saved choice, then browser language, then default", () => {
  const supported = ["ru", "kk", "en"];
  expect(pickLanguage("kk", ["en"], supported, "ru")).toBe("kk");
  expect(pickLanguage("de", ["fr", "en-US"], supported, "ru")).toBe("en");
  expect(pickLanguage(null, ["fr"], supported, "ru")).toBe("ru");
});

it("falls back to Russian and then readable source text", () => {
  initLanguage("fr");
  expect(tr("Cart")).toBe("Корзина");
  expect(tr("Extra label")).toBe("Extra label");
});

it("reports missing or empty translations by language", () => {
  expect(missingKeys({ a: "A", b: "B" }, { a: "" })).toEqual(["a", "b"]);
  for (const [lang, strings] of Object.entries(catalogs)) {
    expect(missingKeys(catalogs.en, strings), lang).toEqual([]);
  }
});

it("includes each literal used in a screen in the reference catalog", () => {
  const sources = import.meta.glob<string>(["./**/*.tsx", "./lib/*.ts", "./api/*.ts"], {
    query: "?raw", eager: true, import: "default",
  });
  const missing = new Set<string>();
  for (const source of Object.values(sources)) {
    for (const [, key] of source.matchAll(/\btr\("([^"]+)"/g)) {
      if (!catalogs.en[key]) missing.add(key);
    }
  }
  expect([...missing]).toEqual([]);
});
