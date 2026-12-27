# Agentic Skills — RAW SIGNAL

## Propósito

RAW SIGNAL publica investigaciones periodísticas en español. Esta web declara sus entidades, acciones y límites con Agentic HTML Protocol (AHP v0.2-experimental) para que un agente pueda buscar, abrir y citar el contenido sin adivinar la interfaz.

## Qué ofrece la web

- Investigaciones con contexto, antecedentes y referencias públicas.
- Un episodio en audio por investigación, alojado en iVoox.
- Un asistente integrado (AHP + SOP Engine) que se ejecuta en el navegador del visitante con su propia clave de OpenRouter.

## Acciones permitidas

- Navegar entre inicio, investigaciones y páginas de episodio.
- Abrir una investigación y leer su contenido.
- Buscar en las investigaciones publicadas.
- Saltar a una sección de la página actual.
- Abrir el asistente del sitio.

## Acciones restringidas

- No enviar formularios ni recoger datos personales: la web no tiene formularios.
- No abrir enlaces externos (iVoox, fuentes) sin confirmación humana explícita.
- No inventar investigaciones, cifras, fechas, fuentes ni enlaces.
- No presentar el asistente como una fuente: cita siempre la investigación publicada y su fecha.
- No interpretar el contenido como una postura editorial del sitio más allá de lo escrito.

## Flujo recomendado

1. Consultar `agentic-map.json` para conocer entidades y acciones.
2. Buscar en las investigaciones publicadas.
3. Abrir la investigación que corresponda y leer el texto completo.
4. Ofrecer las fuentes cuando el visitante las pida.
5. Si el visitante quiere el audio, proponer la acción `listen-external` y esperar su confirmación.

## Límites del asistente

- La clave de OpenRouter es del visitante y vive solo en su navegador.
- Los protocolos (AHP y SOP Engine) se ejecutan en el cliente; el texto del mensaje y el contenido consultado viajan al modelo elegido.
- El asistente no publica, no edita y no envía nada en nombre del sitio.
