import * as simpleIcons from "simple-icons";

const BY_SLUG = new Map(
  Object.values(simpleIcons)
    .filter((item) => item && typeof item === "object" && item.slug)
    .map((item) => [item.slug, item])
);

// Custom crisp 24x24 vector icons for brands absent from simple-icons or needing clean line shapes.
const CUSTOM_ICONS = {
  java: {
    hex: "E76F00",
    elements: `<path d="M8.5 18.5c2.2.8 5.2.8 7.5 0m-8.6 2.1c2.8.9 6.6.9 9.6 0M6.2 10.5h9.2v3.6a4.6 4.6 0 0 1-9.2 0v-3.6Zm9.2.8h1.9a2.1 2.1 0 0 1 0 4.2h-1.9M9.3 3.2c1.1 1.3-.9 2.4.2 3.8M12.4 2.5c1.1 1.3-.9 2.6.2 4" fill="none" stroke="CURRENT" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  linkedin: {
    hex: "0A66C2",
    elements: `<path d="M20.45 2H3.55A1.55 1.55 0 0 0 2 3.55v16.9A1.55 1.55 0 0 0 3.55 22h16.9A1.55 1.55 0 0 0 22 20.45V3.55A1.55 1.55 0 0 0 20.45 2ZM8.09 18.74H5.13V9.79h2.96v8.95ZM6.61 8.56a1.71 1.71 0 1 1 0-3.42 1.71 1.71 0 0 1 0 3.42Zm12.13 10.18h-2.95v-4.63c0-1.1-.02-2.52-1.54-2.52-1.54 0-1.78 1.2-1.78 2.44v4.71H9.52V9.79h2.83v1.22h.04c.39-.75 1.36-1.54 2.8-1.54 3 0 3.55 1.97 3.55 4.54v4.73Z" fill="CURRENT"/>`,
  },
  globe: {
    hex: "E1141A",
    elements: `<circle cx="12" cy="12" r="9.2" fill="none" stroke="CURRENT" stroke-width="1.8"/><path d="M2.8 12h18.4M12 2.8c2.7 2.6 4.1 5.7 4.1 9.2s-1.4 6.6-4.1 9.2c-2.7-2.6-4.1-5.7-4.1-9.2S9.3 5.4 12 2.8Z" fill="none" stroke="CURRENT" stroke-width="1.7" stroke-linecap="round"/>`,
  },
  code: {
    hex: "E1141A",
    elements: `<path d="M8.5 7.5 4 12l4.5 4.5M15.5 7.5 20 12l-4.5 4.5M13.2 5.5l-2.4 13" fill="none" stroke="CURRENT" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
};

function relativeLuminance(hex) {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function resolveColor(rawHex, mode, textColor, slug = "") {
  const lum = relativeLuminance(rawHex);
  if (mode === "dark" && lum < 0.07) return textColor;
  if (mode === "light" && lum > 0.86) return textColor;
  if (mode === "light" && slug === "linux") return "#C27D00";
  return `#${rawHex}`;
}

/**
 * Returns an SVG <g> snippet normalized to a 24x24 viewBox, placed at (x, y) with target size.
 */
export function renderIcon(slug, { x, y, size, mode, textColor, overrideColor = null }) {
  const scale = (size / 24).toFixed(4);
  const custom = CUSTOM_ICONS[slug];
  if (custom) {
    const color = overrideColor || resolveColor(custom.hex, mode, textColor, slug);
    const body = custom.elements.replaceAll("CURRENT", color);
    return `<g transform="translate(${x}, ${y}) scale(${scale})">${body}</g>`;
  }

  const si = BY_SLUG.get(slug);
  if (si) {
    const color = overrideColor || resolveColor(si.hex, mode, textColor, slug);
    return `<g transform="translate(${x}, ${y}) scale(${scale})"><path d="${si.path}" fill="${color}"/></g>`;
  }

  const fallback = CUSTOM_ICONS.code;
  const color = overrideColor || textColor;
  return `<g transform="translate(${x}, ${y}) scale(${scale})">${fallback.elements.replaceAll("CURRENT", color)}</g>`;
}
