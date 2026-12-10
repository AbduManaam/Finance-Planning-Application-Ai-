// Generates platform token files from design/tokens.json.
// Usage: node design/generate.mjs          (write files)
//        node design/generate.mjs --check  (fail if files are stale)
// Also enforces WCAG AA contrast (4.5:1) on every pair in contrastPairs.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokens = JSON.parse(readFileSync(join(root, "design/tokens.json"), "utf8"));
const HEADER = "GENERATED from design/tokens.json by design/generate.mjs. Do not edit.";

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const errors = [];
for (const [mode, colors] of Object.entries(tokens.color)) {
  for (const [name, hex] of Object.entries(colors)) {
    if (!/^#[0-9A-F]{6}$/.test(hex)) errors.push(`${mode}.${name}: "${hex}" must be #RRGGBB uppercase`);
  }
  for (const [fg, bg] of tokens.contrastPairs) {
    const missing = [fg, bg].filter((n) => !(n in colors));
    if (missing.length) {
      errors.push(`${mode}: contrastPairs names unknown colour(s) ${missing.join(", ")}`);
      continue;
    }
    const ratio = contrast(colors[fg], colors[bg]);
    if (ratio < 4.5) errors.push(`${mode}: ${fg} on ${bg} contrast ${ratio.toFixed(2)} < 4.5`);
  }
}
if (Object.keys(tokens.color.light).join() !== Object.keys(tokens.color.dark).join()) {
  errors.push("light and dark must define the same colour names in the same order");
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}

const kColor = (hex) => `Color(0xFF${hex.slice(1)})`;
const kotlin = `// ${HEADER}
package app.payplan.core.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

${["light", "dark"].map((mode) => `internal object ${mode === "light" ? "Light" : "Dark"}Tokens {
${Object.entries(tokens.color[mode]).map(([n, h]) => `    val ${n} = ${kColor(h)}`).join("\n")}
}`).join("\n\n")}

internal object TypeTokens {
${Object.entries(tokens.typography).map(([n, t]) =>
  `    val ${n} = TypeToken(size = ${t.size}.sp, lineHeight = ${t.lineHeight}.sp, weight = ${t.weight})`).join("\n")}
}

object Spacing {
${Object.entries(tokens.spacing).map(([n, v]) => `    val ${n} = ${v}.dp`).join("\n")}
}

object Radius {
${Object.entries(tokens.radius).map(([n, v]) => `    val ${n} = ${v}.dp`).join("\n")}
}

object Sizes {
${Object.entries(tokens.size).map(([n, v]) => `    val ${n} = ${v}.dp`).join("\n")}
}
`;

const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const cssVars = (obj, prefix, unit = "") =>
  Object.entries(obj).map(([n, v]) => `  --pp-${prefix}${kebab(n)}: ${v}${unit};`).join("\n");
const css = `/* ${HEADER} */
:root {
${cssVars(tokens.color.light, "color-")}
${cssVars(tokens.spacing, "space-", "px")}
${cssVars(tokens.radius, "radius-", "px")}
${cssVars(tokens.size, "size-", "px")}
}

@media (prefers-color-scheme: dark) {
  :root {
${cssVars(tokens.color.dark, "color-").replace(/^/gm, "  ")}
  }
}
`;

const tsObject = (obj, quote = false) =>
  Object.entries(obj).map(([n, v]) => `  ${n}: ${quote ? `'${v}'` : v},`).join("\n");
const ts = `// ${HEADER}

export const lightColors = {
${tsObject(tokens.color.light, true)}
};

export type ColorName = keyof typeof lightColors;

export const darkColors: Record<ColorName, string> = {
${tsObject(tokens.color.dark, true)}
};

export const typography = {
${Object.entries(tokens.typography).map(([n, t]) =>
  `  ${n}: { fontSize: ${t.size}, lineHeight: ${t.lineHeight}, fontWeight: '${t.weight}' },`).join("\n")}
} as const;

export type TypeName = keyof typeof typography;

export const spacing = {
${tsObject(tokens.spacing)}
} as const;

export const radius = {
${tsObject(tokens.radius)}
} as const;

export const sizes = {
${tsObject(tokens.size)}
} as const;
`;

const outputs = {
  "android/core-ui/src/main/kotlin/app/payplan/core/ui/theme/Tokens.kt": kotlin,
  "admin-web/src/tokens.css": css,
  "mobile/src/ui/theme/tokens.ts": ts,
};
const check = process.argv.includes("--check");
let stale = false;
for (const [rel, content] of Object.entries(outputs)) {
  const path = join(root, rel);
  const current = existsSync(path) ? readFileSync(path, "utf8") : null;
  if (check) {
    if (current !== content) { console.error(`stale: ${rel} (run make tokens)`); stale = true; }
  } else if (current !== content) {
    writeFileSync(path, content);
    console.log(`wrote ${rel}`);
  }
}
if (stale) process.exit(1);
