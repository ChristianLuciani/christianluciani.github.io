/**
 * check-redirects — gate E2E de la emisión de redirects del artefacto
 * (F1 de la review de #195: sin este gate, borrar el loop de build.ts dejaba
 * CI verde y restauraba en silencio el 404 de producción).
 *
 * Las reglas NO se declaran acá ni se pinea el id del default: se derivan del
 * registro con el mismo env que usa build.ts (buildThemes +
 * resolveThemeAddress), así un flip de default.ts mueve el gate solo. Exige
 * que dist/ tenga el archivo de cada regla con el meta refresh apuntando al
 * destino derivado.
 *
 * Uso: tsx tools/check-redirects.ts [dist]     (default: dist)
 * Exit: 0 OK · 1 falta el archivo o no apunta al destino · 2 uso/error.
 * El módulo es importable (los tests llamán checkRedirects directamente).
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildThemes } from "../src/themes/index.ts";
import { declaredRedirects, resolveThemeAddress, type DeclaredRedirect } from "../src/themes/site.ts";
import { pageFile } from "../src/artifact/pages.ts";

/** Reglas derivadas del registro, con el mismo env que usa build.ts. */
export function expectedRedirects(): DeclaredRedirect[] {
  const themes = buildThemes();
  return declaredRedirects(themes.map((theme) => ({ theme, address: resolveThemeAddress(theme) })));
}

/** Messages de fallo; vacío = OK. `rules` inyectable para los tests. */
export function checkRedirects(outDir: string, rules: readonly DeclaredRedirect[] = expectedRedirects()): string[] {
  const failures: string[] = [];
  for (const rule of rules) {
    const file = resolve(outDir, pageFile(rule.from));
    if (!existsSync(file)) {
      failures.push(`falta ${file} (redirect ${rule.from} → ${rule.to})`);
      continue;
    }
    const html = readFileSync(file, "utf8");
    // Match EXACTO con comilla de cierre: `url=/` como substring matchearía
    // `url=/otro-lado/` (colisión de prefijo) y el gate pasaría en falso.
    // Si redirectHtml cambia el formato del meta, el gate falla ruidoso
    // (fail-closed), que es lo que un gate debe hacer.
    if (!html.includes(`content="0; url=${rule.to}"`)) {
      failures.push(`${file} no apunta al destino derivado ${rule.to}`);
    }
  }
  return failures;
}

/* Invocación directa (mismo patrón realpath de verify-pagination.mjs: argv[1]
 * conserva el path del symlink mientras import.meta.url viene realpath-eado). */
function invokedDirectly(): boolean {
  if (process.argv[1] == null) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) {
  const outDir = resolve(process.cwd(), process.argv[2] ?? "dist");
  const rules = expectedRedirects();
  const failures = checkRedirects(outDir, rules);
  for (const failure of failures) console.error(`❌ redirects:check — ${failure}`);
  if (failures.length > 0) process.exit(1);
  console.log(`✅ redirects:check — ${rules.length} redirect(s) verificados en ${outDir}`);
}
