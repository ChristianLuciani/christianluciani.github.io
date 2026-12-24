/**
 * Tests del gate E2E de redirects (F1 de la review de #195). Las reglas se
 * inyectan sintéticas para no depender del default vigente; un test de
 * integración usa las reglas reales del registro.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { redirectHtml } from "../src/artifact/pages.ts";
import { checkRedirects, expectedRedirects } from "./check-redirects.ts";

const tempDirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "redirects-check-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

function writeRule(dir: string, from: string, html: string): void {
  const file = join(dir, from, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html, "utf8");
}

describe("redirects:check — gate E2E de la emisión", () => {
  const rules = [{ from: "viejo", to: "/" }];

  it("pasa cuando dist/ tiene el archivo con el meta refresh al destino", () => {
    const dir = tempDir();
    writeRule(dir, "viejo", redirectHtml("/"));
    expect(checkRedirects(dir, rules)).toEqual([]);
  });

  it("falla cuando falta el archivo del redirect (el 404 que el gate existe para cazar)", () => {
    const failures = checkRedirects(tempDir(), rules);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(/falta .*viejo\/index\.html/);
  });

  it("falla cuando el archivo existe pero no apunta al destino derivado", () => {
    const dir = tempDir();
    writeRule(dir, "viejo", redirectHtml("/otro-lado/"));
    const failures = checkRedirects(dir, rules);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(/no apunta al destino derivado/);
  });

  it("integración con el registro real: las reglas derivadas se verifican en un dist construido a mano", () => {
    const real = expectedRedirects();
    if (real.length === 0) return; // default que declara raíz: no hay redirect que verificar
    const dir = tempDir();
    for (const rule of real) writeRule(dir, rule.from, redirectHtml(rule.to));
    expect(checkRedirects(dir, real)).toEqual([]);
    // y sin construir nada, el mismo gate falla (el archivo no existe)
    expect(checkRedirects(tempDir(), real).length).toBe(real.length);
  });
});
