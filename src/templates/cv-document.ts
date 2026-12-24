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
 *
 * Vive en un módulo HOJA (sin imports) para que el publicador
 * (src/artifact/pages.ts) lo lea sin arrastrar el grafo de templates: inyecta
 * `<meta name="cv-document-online">` en el artefacto de `dist/` y el gate de
 * paginación (tools/print-cv/verify-pagination.mjs, que corre con node plano)
 * lee el estado desde ese meta en vez de grepear el marcador #print-cv
 * (F2 de la review de #194).
 */
export const CV_DOCUMENT_ONLINE = false;
