/**
 * A design token's value for places that need a real color string instead of CSS (chart and map
 * libraries). Reads the custom property from styles/tokens.css, so colors stay in one file.
 */
export function token(name: string): string {
  if (typeof window === "undefined") return "";
  return getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
}
