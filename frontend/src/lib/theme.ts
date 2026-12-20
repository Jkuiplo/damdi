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
