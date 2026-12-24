/**
 * Ensamblado del CV (SPEC §5.4/§8 FASE 5.3 · ADR-001): index.html es 100%
 * generado a partir de src/templates + la narrativa del tema recibido.
 * `assembleHtml()` es la fuente de verdad del output; build.ts lo escribe a
 * disco y Vite lo bundlea.
 *
 * El tema es un PARÁMETRO, nunca un import: ningún template conoce un id de
 * tema. Sin opciones resuelve el default del registro; build.ts le pasa el
 * `SITE_THEME` ya resuelto.
 */
import { bodyOpen } from "./body_open.ts";
import { coverHtml } from "./cover_html.ts";
import { footerHtml } from "./footer_html.ts";
import { headHtml } from "./head_html.ts";
import { heroHtml } from "./hero_html.ts";
import { nowHtml } from "./now_html.ts";
import { planoHtml } from "./plano_html.ts";
import { printCvHtml } from "./print_cv_html.ts";
import { roomsHtml } from "./sala_html.ts";
import type { CvProfile } from "../data/profile.types.ts";
import { PROFILE } from "../data/profile.generated.ts";
import { DEFAULT_THEME, resolveTheme, withNarrative } from "../themes/index.ts";
import type { NarrativeManifest } from "../themes/types.ts";

const FOOTER = `</body>
</html>
`;

/**
 * Selector de render: id de tema (string: el build lo lee de `SITE_THEME`, así
 * que el valor no se puede garantizar en tipos) o un manifest ya resuelto
 * (tooling/tests). `resolveTheme` es quien valida el id en runtime.
 */
export interface AssembleOptions {
  theme?: string | NarrativeManifest;
}

/**
 * index.html completo (orden = orden histórico del monolito).
 *
 * `theme` se instala como narrativa activa SÓLO durante el ensamblado: copy,
 * salas, numeración y navegación salen de ahí. `withNarrative` restaura la
 * anterior incluso si un template lanza, así que el proceso no queda sucio.
 */
/**
 * CV DOCUMENT ONLINE — interruptor del documento CV imprimible.
 *
 * En `false` los bloques `#print-cv` / `#print-cv-en` NO se emiten: el CV no
 * viaja en el HTML servido (ni en el source ni por Ctrl+P, que imprime la
 * página normal porque la regla de print de la piel va scopeada con `:has()`).
 * Ocultar el botón no alcanza: un bot lee el source. El renderizador
 * `printCvHtml` se conserva intacto para reactivar el documento con `true`.
 * El botón de descarga sigue en el DOM oculto (CV_DOWNLOAD_VISIBLE en
 * cover_html.ts); los hechos del CV siguen en las salas visibles del sitio.
 */
export const CV_DOCUMENT_ONLINE = false;

/**
 * true si la clave del pack quedó sin superficie en el render por el gate del
 * documento CV: su único consumidor es `printCvHtml`, que se conserva intacto
 * y se prueba directo (print_cv.test.ts). Los gates de claves huérfanas
 * (themes:check y los tests de copy) la saltan mientras el documento esté apagado.
 */
export function copyKeyGatedOff(key: string): boolean {
  return !CV_DOCUMENT_ONLINE && key.startsWith("print.");
}

export function assembleHtml({ theme = DEFAULT_THEME }: AssembleOptions = {}): string {
  const narrative = typeof theme === "string" ? resolveTheme(theme) : theme;
  return withNarrative(narrative, () =>
    headHtml() +
    bodyOpen() +
    // El print deriva del SSOT (CvProfile): el snapshot es `as const`, de ahí el cast.
    // Dos variantes deterministas (ES `#print-cv`, EN `#print-cv-en`): la piel
    // del tema muestra en `@media print` la del `html[lang]` activo (#160).
    // Compuertado por CV_DOCUMENT_ONLINE: apagado, el CV no está en el HTML.
    (CV_DOCUMENT_ONLINE
      ? printCvHtml(PROFILE as unknown as CvProfile) +
        printCvHtml(PROFILE as unknown as CvProfile, "en")
      : "") +
    coverHtml() +
    heroHtml() +
    // Feed estático (#117): chrome, no hecho citable; va bajo el bloque de
    // identidad y por encima del plano del museo.
    nowHtml() +
    planoHtml() +
    roomsHtml() +
    footerHtml() +
    FOOTER
  );
}
