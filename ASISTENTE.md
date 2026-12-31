# Asistente del sitio (AHP + SOP Engine)

La web incluye un asistente flotante que busca en las investigaciones, abre el episodio y ejecuta las acciones de la página. Se ejecuta en el navegador del visitante con su propia clave de OpenRouter. No hay backend.

## Después de cada publicación

Desde la raíz del repositorio, una vez por publicación:

```
node scripts/sync-asistente.mjs
```

Reconstruye `assets/assistant/content-index.json`, `assets/assistant/site-data.js`, `agentic-map.json` y sus copias en `.well-known/`, y vuelve a insertar las etiquetas y los atributos `agentic-*` en todas las páginas. Es idempotente y no necesita dependencias: solo Node.

## Si una página nueva no lleva el asistente

El script lo añade, pero cada página necesita dos líneas (con `../` delante en `episodios/`):

```html
<link rel="stylesheet" href="assets/assistant/assistant.css">   <!-- antes de </head> -->
<script src="assets/assistant/site-data.js"></script>
<script type="module" src="assets/assistant/assistant.bundle.js"></script>  <!-- antes de </body> -->
```

## Cómo navega el asistente (sin ventanas nuevas)

- Los destinos del propio sitio se abren **en la misma ventana**: el asistente ejecuta la acción AHP declarada en la página (`agentic-action` + `href`); si no existe ese elemento, navega en la pestaña actual. Las rutas relativas se resuelven desde la raíz del sitio, también en las páginas de `episodios/`.
- «Leer aquí» sigue trayendo la investigación al lector del asistente, sin salir de la página.
- Los enlaces externos (iVoox, fuentes) mantienen la política de AHP: pestaña nueva y `noopener`, solo tras el clic del visitante.

## Qué no se toca

- `assets/assistant/assistant.bundle.js` y `assistant.css`: son el widget. Solo cambian si cambia el asistente; se regeneran con `node scripts/bundle.mjs` (requiere `npm install`).
- `agentic.json` y `agentic-skills.md`: se mantienen a mano. `agentic-map.json` y `content-index.json` son generados.

## Atributos agentic-* que inserta el script

| Elemento | Atributo | Política |
| --- | --- | --- |
| Enlaces del menú | `agentic-action="navigate"` | `public` |
| Tarjetas y enlaces a episodios | `agentic-action="open-investigation"` + `agentic-entity="investigation.<slug>"` | `public` |
| Enlaces a iVoox | `agentic-action="listen-external"` | `requires-human-confirmation` |
| Referencias y fuentes | `agentic-action="open-source"` | `requires-human-confirmation` |
| Encabezados con `id` | `agentic-action="scroll-to"` + `agentic-entity="section.<id>"` | `public` |
| `<article class="article">` | `agentic-role="article"` + `agentic-entity` | — |

El asistente lee estos atributos en tiempo de ejecución: una acción nueva con su política aparece sin tocar código.
