import { useSyncExternalStore } from "react";
import { token } from "./tokens";

export function setTheme(dark: boolean) {
  const theme = dark ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("damdi.theme", theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", token("bg"));
}

export function initTheme() {
  const saved = localStorage.getItem("damdi.theme");
  setTheme(saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
}

function onThemeChange(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** For the map, which cannot read CSS variables: re-renders the component when the theme is switched. */
export const useDark = () =>
  useSyncExternalStore(onThemeChange, () => document.documentElement.dataset.theme === "dark");
