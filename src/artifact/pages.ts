/**
 * PÁGINAS DEL ARTEFACTO (SPEC §8 FASE 5.5 · ADR-001 D12).
 *
 * El render (`assembleHtml`) es el DOCUMENTO: no conoce origen, prefijo ni
 * subpath, así que su golden queda intacto (invariante del epic #125). Publicar
 * es un paso aparte, sólo para `dist/`: acá se le aplican la dirección del tema
 * (canónica, `og:url`, `og:image`) y las rutas raíz-absolutas que el artefacto
 * necesita para resolver desde cualquier subpath.
 *
 * Todo lo de este módulo es determinista y sin I/O, para probarlo sin Vite.
 */
import { DEFAULT_ORIGIN, pageUrl, servedAssetPath, type SiteAddress } from "../themes/site.ts";
import { CV_DOCUMENT_ONLINE } from "../templates/cv-document.ts";

/** Tag del entry en el HTML fuente (contrato de `assembleHtml`). */
export const SOURCE_ENTRY = `<script type="module" crossorigin src="/src/main.ts"></script>`;

/** Ruta de la página de un tema dentro del artefacto: `<path>/index.html`. */
export function pageFile(path: string): string {
  const themePath = path.replace(/^\/+|\/+$/g, "");
  return themePath ? `${themePath}/index.html` : "index.html";
}

interface ManifestChunk {
  readonly file: string;
  readonly isEntry?: boolean;
}

/** Ruta del entry del bundle (raíz del artefacto), desde el manifest de Vite. */
export function entryPath(
  manifest: Record<string, ManifestChunk>,
  match = "src/main.ts"
): string {
  const entry = Object.entries(manifest).find(
    ([key, chunk]) => chunk.isEntry && key.includes(match)
  );
  if (!entry) {
    throw new Error(
      `build: el manifest de Vite no declara un entry que contenga "${match}"; corré \`vite build --manifest\` antes de \`build.ts --dist\``
    );
  }
  return `/${entry[1].file.replace(/^\/+/, "")}`;
}

/**
 * Reemplaza el tag del módulo fuente por el del bundle. Falla si el contrato de
 * `assembleHtml` cambió: publicar un HTML que referencia `/src/main.ts` deja el
 * sitio sin JS en producción, y ese fallo tiene que verse en el build.
 */
export function injectEntry(html: string, entry: string): string {
  if (!html.includes(SOURCE_ENTRY)) {
    throw new Error(
      `build: la página no contiene el entry ${SOURCE_ENTRY}; actualizá src/artifact/pages.ts`
    );
  }
  return html.replace(
    SOURCE_ENTRY,
    `<script type="module" crossorigin src="${entry}"></script>`
  );
}

/**
 * `sitemap.xml` con todas las URLs publicadas por ESTE artefacto. Sin `lastmod`:
 * no hay fecha por página y un mtime de filesystem haría el archivo no
 * determinista (dos builds del mismo commit deben dar los mismos bytes).
 */
export function sitemapXml(addresses: readonly SiteAddress[]): string {
  const urls = [...new Set(addresses.map((address) => pageUrl(address)))].sort();
  const entries = urls
    .map((url) => `  <url>\n    <loc>${url}</loc>\n  </url>\n`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}</urlset>\n`;
}

/**
 * Página de redirect para un subpath DECLARADO que ya no publica (el default
 * deriva a la raíz): GitHub Pages es estático, no hay redirects de servidor,
 * así que el artefacto emite un HTML mínimo con meta refresh inmediato,
 * canonical al destino y `noindex` (no es contenido; no va al sitemap).
 * `to` es raíz-absoluta (`/` o `<base>/`): resuelve en cualquier host, incluido
 * el preview local.
 */
export function redirectHtml(to: string): string {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=${to}">
<link rel="canonical" href="${to}">
<meta name="robots" content="noindex">
<title>Redirigiendo…</title>
</head>
<body>
<p>Esta página se movió a <a href="${to}">${to}</a>.</p>
</body>
</html>
`;
}

/**
 * Tags cuyos atributos referencian un archivo del artefacto. `<a href>` queda
 * afuera de ESTE pass porque es navegación; las rutas internas raíz-absolutas
 * de `<a href="/…">` se prefijan en un pass aparte (abajo), igual que los
 * assets: bajo SITE_BASE son rutas del artefacto y deben llevar el prefijo.
 */
const ASSET_TAG = /<(img|link|script|source|audio|video|iframe)\b[^>]*>/gi;
const ASSET_ATTRIBUTE = /\b(src|href|data-local)="([^"]*)"/gi;

/**
 * Aplica la dirección del artefacto a una URL de asset:
 *   · absoluta (`https:`), `data:`, `mailto:` o `//host` → se deja igual (CDN,
 *     enlaces externos, atributos ya resueltos);
 *   · raíz-absoluta (`/assets/…`) → se le antepone el `base` (una vez);
 *   · relativa al documento (`assets/icons/…`, la que emite el render) → se
 *     vuelve raíz-absoluta: una ruta relativa resuelve contra el directorio de
 *     la página y en un subpath apunta a `<path>/assets/…`, que no existe.
 */
export function withArtifactBase(url: string, address: SiteAddress): string {
  const value = url.trim();
  if (!value) return url;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return url;
  const base = address.base;
  if (value.startsWith("/")) {
    if (!base || value === base || value.startsWith(`${base}/`)) return value;
    return `${base}${value}`;
  }
  return `${base}/${value.replace(/^\.?\//, "")}`;
}

/** URL absoluta de un asset del sitio: `<origin><base><ruta>`. */
function absoluteAsset(url: string, address: SiteAddress): string {
  const value = url.trim();
  if (/^https?:\/\//i.test(value)) {
    if (!value.startsWith(`${DEFAULT_ORIGIN}/`)) return value; // CDN configurada
    return `${address.origin}${servedAssetPath(value.slice(DEFAULT_ORIGIN.length), address)}`;
  }
  if (value.startsWith("/")) {
    return `${address.origin}${servedAssetPath(value, address)}`;
  }
  return `${address.origin}${servedAssetPath(`/${value}`, address)}`;
}

/**
 * Identidad del tema en el documento publicado (F1 del pase fresco de #159).
 *
 * El bundle es compartido: el runtime no puede saber en qué página corre si la
 * página no lo declara. Se inyecta `<html data-theme="<id>">` SÓLO al publicar
 * (el render fuente y su golden no llevan atributo) y `src/ts/app/theme.ts` lo
 * lee como primer efecto del bundle.
 */
export function withThemeIdentity(html: string, themeId: string): string {
  if (!/^[a-z0-9-]+$/.test(themeId)) {
    throw new Error(`build: id de tema inválido para data-theme: "${themeId}"`);
  }
  const tag = /<html\b[^>]*>/i.exec(html);
  if (!tag) {
    throw new Error("build: el documento publicado no tiene <html>; no se puede declarar data-theme");
  }
  if (/\bdata-theme\s*=/.test(tag[0])) {
    throw new Error(`build: el documento ya declara data-theme (${tag[0]}); no se duplica`);
  }
  return html.replace(tag[0], tag[0].replace(/>$/, ` data-theme="${themeId}">`));
}

/**
 * Publica el documento renderizado en la dirección de un tema: declara la
 * identidad del tema (`data-theme`), agrega `canonical`, reescribe
 * `og:url`/`og:image`/`twitter:image` al origen y prefijo del tema, y hace
 * raíz-absolutas (con `base`) las rutas de assets.
 *
 * `themeId` es obligatorio en el build: sin identidad el runtime no puede
 * resolver salas, copy ni i18n del tema (lo verifica `themes:assets`).
 * `icons` mapea `<ruta servida sin base>` → `data:` URI: los iconos de contacto
 * se inlinean sólo en el artefacto (0 requests, `docs/cdn-decision.md`), porque
 * el render los emite relativos y en un subpath no resolverían.
 * Devuelve las referencias de icono que quedaron sin reemplazo: un icono nuevo
 * sin archivo tiene que romper el build, no publicar un 404.
 */
export function publishPage(
  html: string,
  address: SiteAddress,
  icons: ReadonlyMap<string, string> = new Map(),
  themeId?: string
): { html: string; missing: readonly string[] } {
  const canonical = pageUrl(address);
  let output = themeId === undefined ? html : withThemeIdentity(html, themeId);

  // Canonical = URL de ESTA página, justo después del og:url del documento.
  output = output.replace(
    /(<meta property="og:url" content=")[^"]*(">\n)/,
    `$1${canonical}$2<link rel="canonical" href="${canonical}">\n`
  );
  if (!output.includes('rel="canonical"')) {
    throw new Error(
      "build: no se pudo insertar canonical; el head renderizado ya no tiene `og:url` en la forma esperada"
    );
  }

  // Estado del documento CV en el artefacto (F2 de la review de #194): el gate
  // de paginación lee ESTE meta en vez de grepear el marcador #print-cv, así
  // distingue «apagado a propósito» de «desapareció por un bug de render» y
  // detecta la fuga inversa (apagado pero el bloque colado en el HTML). Es del
  // artefacto, como data-theme: el render fuente y su golden no lo llevan.
  if (!output.includes('name="cv-document-online"')) {
    output = output.replace(
      /(<link rel="canonical" href="[^"]*">)/,
      `$1\n<meta name="cv-document-online" content="${CV_DOCUMENT_ONLINE}">`
    );
    if (!output.includes('name="cv-document-online"')) {
      throw new Error("build: no se pudo insertar el meta cv-document-online junto al canonical");
    }
  }

  // OG/Twitter image: origen + prefijo del tema (o la CDN tal cual).
  output = output.replace(
    /((?:property="og:image"|name="twitter:image") content=")([^"]*)(")/g,
    (_match, head: string, url: string, tail: string) =>
      `${head}${absoluteAsset(url, address)}${tail}`
  );

  // Assets raíz-absolutos con el prefijo del artefacto (favicons, thumbs,
  // logo del print, QR, iconos, bundle inyectado).
  output = output.replace(ASSET_TAG, (tag) =>
    tag.replace(
      ASSET_ATTRIBUTE,
      (_match, attr: string, url: string) => `${attr}="${withArtifactBase(url, address)}"`
    )
  );

  // Anclajes internos raíz-absolutos (<a href="/clients/">): rutas del propio
  // artefacto → mismo tratamiento que los assets (prefijo base, una vez).
  output = output.replace(/<a\b[^>]*\bhref="(\/(?!\/)[^"]*)"/g, (tag, url: string) =>
    tag.replace('href="' + url + '"', 'href="' + withArtifactBase(url, address) + '"')
  );
  for (const [served, dataUri] of icons) {
    output = output.split(`src="${servedAssetPath(served, address)}"`).join(`src="${dataUri}"`);
  }
  const missing = [...output.matchAll(/src="([^"]*\/assets\/icons\/[^"]+)"/g)].map(
    (match) => match[1]
  );

  return { html: output, missing };
}
