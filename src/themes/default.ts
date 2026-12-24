/**
 * CONFIGURACIÓN DEL SITIO — el tema default.
 *
 * Cambiar el default es editar SOLAMENTE la línea de acá abajo y regenerar los
 * artefactos (`npm run golden:update && npm run build:html`): la raíz del sitio
 * la DERIVA `resolveThemeAddress()` (site.ts) de este id, así que ningún
 * manifest, template ni test necesita saber quién es el default.
 *
 * Por qué un módulo hoja: lo importan `index.ts` (registro) y `site.ts`
 * (direcciones); si el default viviera en `index.ts`, `site.ts` lo importaría
 * y habría ciclo. Acá no importa nada en runtime (sólo el tipo, que se borra
 * en compilación).
 */
import type { ThemeId } from "./index.ts";

export const DEFAULT_THEME: ThemeId = "ingenieria";
