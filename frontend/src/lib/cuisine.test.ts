import { expect, it } from "vitest";
import { initLanguage } from "../i18n";
import { cuisineLabel } from "./cuisine";

it.each([["ru", "Японская кухня"], ["kk", "Жапон асханасы"], ["en", "Japanese"]])(
  "merges Japanese cuisine aliases in %s and retains custom cuisines", (lang, expected) => {
    initLanguage(lang);
    expect([...new Set(["Japanese", "Японская кухня", " японский "].map(cuisineLabel))]).toEqual([expected]);
    expect(cuisineLabel("Fusion")).toBe("Fusion");
  },
);
