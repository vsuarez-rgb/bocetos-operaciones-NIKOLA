# Plan · Unilineal parte 2: tramos, frente del tablero y notas de obra

Estado al 07-12-2026. Lo que falta para que los "Planos contratista" de la app queden como los traspasos de AutoCAD.
Referencias: ON 982 (TFV separado), ON 963 (TGyFV) y ON 909 (SmartGuard + batería + tablero de electromovilidad).

## Ya hecho

| Qué | Commit |
|---|---|
| Unilineal parte 1, F1–F5: `js/fuente-datos.js` como fuente única, rayas «----» en los datos vacíos, unilineal llenado desde la ficha, textos fijos como AutoCAD, letra 35 % más grande | b479e21 → 97050b7 |
| Unilineal editable: ya no se pega el «Falta: …» a los textos | cd8e54d |
| Letras como AutoCAD (Arial y notas monoespaciadas, sin borde) y menú «Aa Letras» (blancas o negras; todas las páginas, solo planos, esta página o las elegidas) | 898a701 |
| F6a: configuración del sistema y tramos (`js/tramos.js`), migración, tablas con filas `{TRAMO …}`, Lámina 02, arreglos de paso | 04534b1 |
| F6b: unilineal como el ON 909 (etiqueta por tramo CA, cadena con SmartGuard, TEV, cargador y batería desde la ficha, ajuste al alto) | 3addf33 |
| F7a: frente del tablero dibujado (`js/tablero.js`: piezas en mm → SVG; aviso si no caben) | 7d9e135 |
| F7b: bloque «Frente del tablero» en el informe, migración de la imagen vacía, textos con doble clic | 7d9e135 |
| F7c: frentes en el DXF, capa TABLERO (1:1 en mm, a la derecha de la planta) | 9eb1744 |
| F8a: notas de obra sugeridas con casillas, campo {NOTAS DE OBRA}, tipo de cubierta por techo | eee8b41 |
| F8b: bloques «Detalle de anclaje» (SVG propio por cubierta) e «IMPORTANTE» con flecha | sin commit |

## Cómo se trabaja

- Tres fases: **F6 → F7 → F8**. Antes de editar se muestra el plan; al terminar cada fase, capturas, un resumen de los archivos cambiados y lo que quedó pendiente. Luego se espera el OK.
- No se borran archivos. No hay commit ni push sin preguntar.
- Se prueba con ON 959, ON 000 y un proyecto nuevo de cada configuración. Falta el `.nikola.json` de ON 959.
- Repo público: los documentos y las pruebas no llevan datos de clientes.
- Al cerrar cada fase se actualiza `docs/PENDIENTES.md`.

---

## F6 · Configuración del sistema y tramos

Se partió en **F6a** (datos, tramos, tablas y arreglos de paso: hecha) y **F6b** (unilineal como el ON 909: hecha). Sigue **F7**.

**F6b, decidido al hacerla:** con SmartGuard el empalme entra al GRID y el BACKUP alimenta el tablero general por el eje (ya no se dibuja «② Consumos con respaldo»); la etiqueta SmartGuard – Empalme va bajo el empalme con guía, como en el ON 909. El TEV lleva «Tablero plástico / Grado protección IP65 / ---- circuitos» (la ficha no tiene datos del TEV). Cargador: SAVE Marca + Modelo, tipo, corriente máxima y capacidad (filas 360–366). Batería: BATERÍA Marca + Módulo de potencia, Modelo, Química, Energía, Potencia máxima y peak, Tensión (filas 94–103). Si el dibujo no cabe en el alto de la hoja se achica entero.

**Filas reales de la ficha (Distancia):** UG – Inversor 190, Inversor – TFV 224, TFV – TG 258, TG – Empalme 292, TG – SAVE 326 (cargador). No hay filas para SmartGuard, batería ni TEV – Cargador: esos largos salen del dibujo o del panel.

**Decidido:** conductor por defecto 8,37 mm² en los tramos del inversor, el de TG – Empalme en los del SmartGuard, 6 mm² en los del cargador y «----» en la batería. Tabla CC: solo el string más largo. El chip «Cargador EV» no se marca solo desde la ficha. Hay un tramo más, **TG – Cargador**, para el cargador que cuelga del TG sin TEV.

**Problema.** `calcCA` (js/geom.js) conoce solo 2 tramos fijos (`inv-tg`, `tg-emp`), con 8,37 mm². Las tablas «RESUMEN CANALIZACIÓN» y «DISTANCIAS» (js/informe/modelo.js) tienen 3 filas fijas. Los traspasos reales tienen de 3 a 7 tramos.

**Configuración (topología).** `topologia(p)` en `js/fuente-datos.js`, sacada de la base del unilineal (`BASES_UNI`) y de `p.uni.extras`:
- `tfv`: TFV separado del TG (false = TGyFV, un solo tablero)
- `sg`: SmartGuard entre el empalme y el TG
- `bat`: batería (DC/DC al puerto del inversor)
- `tev`: tablero de electromovilidad y cargador, alimentados desde el TG

En el panel del Unilineal, arriba, van 4 chips activables: «TFV separado · SmartGuard · Batería · Cargador EV». Cambian la base sugerida. La ficha los prellena (cargador; Baterías, filas 93–103).

**Tramos**

| Tramo | Existe si | Tipo |
|---|---|---|
| Paneles – Inversor | siempre (en las tablas, el string más largo) | CC |
| Inversor – TFV | `tfv` | CA |
| TFV – TG | `tfv` | CA |
| Inversor – TGyFV | `!tfv` | CA |
| TG – SmartGuard | `sg` | CA |
| SmartGuard – Empalme | `sg` | CA |
| TG – Empalme | `!sg` | CA |
| Batería – Inversor | `bat` | CC batería |
| TG – TEV | `tev` | CA |
| TEV – Cargador | `tev` | CA |

Datos de cada tramo:
- **Largo:** manda el dibujo; si no hay ruta, la ficha; si no, «----».
- **Conductor y calibre:** de la ficha; si falta, un valor por defecto por tramo.
- **Ducto A/B/C (tipo y diámetro):** de la ficha; por defecto EMT Ø32 + Flex. Reforzada Heavy Duty Ø32.
- **Corriente de diseño:** Iac del inversor, del cargador o de la batería.
- **Caída de tensión (V y %) y protección de cabecera.**

**Caída de tensión.** CC ≤ 1,5 % (ya está en normas). CA ≤ 3 % **acumulada** desde el inversor hasta el empalme. Si se pasa, sale un aviso en el panel y la celda en rojo en pantalla.

**Rutas dibujadas**
- El selector «Tramo» (editor.js, cerca de las líneas 1213 y 1257) muestra solo los tramos de la topología.
- El tramo se asigna solo cuando los extremos de la ruta tocan dos equipos (por ejemplo, inversor y TFV → «Inversor – TFV»). Si no se puede deducir, queda «—» y aparece en «Campos por completar».
- Migración sin perder datos:
  - `inv-tg` pasa a `inv-tfv` (si `tfv`) o a `inv-tgyfv`.
  - `tg-emp` queda como `tg-emp`, o pasa a `sg-emp` si hay SmartGuard.
- En `TRAMOS_FICHA`, cada tramo se asocia a su fila de Distancia en la ficha: Inversor–TFV 239–270, TFV–TG, TG–Empalme 275–302, SAVE 359–382, Baterías 93–103. Hay que revisarlas en el diccionario.

**Dónde se ve**
- **Unilineal:** una etiqueta de conductor (`cond()`) por cada tramo CA. Bases nuevas o revisadas, igual al ON 909:
  - La cadena: Empalme → Smart Guard (GRID/BACKUP) → TGyFV → TFV → Inversor.
  - Batería en el inversor: DC SWITCH, «Módulo DC/DC Huawei LUNA2000-…», tecnología, Pmax, Emax, V.
  - Tablero de electromovilidad aparte: «Tablero plástico / Grado protección IP65 / N circuitos», 2x40A 6kA Curva C + diferencial 2x40A Tipo A-SI 30mA.
  - Cargador: marca y modelo, Tipo 2, corriente máxima, potencia de carga.
- **«RESUMEN CANALIZACIÓN» y «DISTANCIAS»:** las filas salen de los tramos que existen. Un marcador nuevo, por ejemplo `{TRAMOS}`, se expande al rellenar la tabla.
- **Cuadros CC/CA de la Lámina 02:** los mismos tramos.

---

## F7 · Frente del tablero dibujado

**F7a hecha (07-12-2026, 7d9e135):** `js/tablero.js` arma un frente por tablero (TGyFV o TG + TFV, y TEV) como lista de piezas en mm y lo pasa a SVG (`tableroSVG`); `piezasTableros` queda para el DXF. Protecciones de `datosTablero` (js/lamina.js), las mismas del unilineal. Caja de la ficha (alto × ancho × prof.) o 500 × 400 con «----». Rótulos como el ON 982 («DISY. (G)», «DIF. (FV)»); con TFV separado el sensor y el fusible van en el TG. DDSU666 = 2 módulos (ficha EMAT). 

**F7b hecha (07-12-2026, 7d9e135):** bloque `tipo: 'tablero'` («Frente del tablero») en el informe (js/informe/pagina.js, modelo.js, informe.js): elige qué tablero (todos o uno); muestra en el panel lo que falta de la ficha y el aviso si no caben. La plantilla «Unilineal y tablero» lo trae en vez de la imagen vacía, y `migrarImagenTablero` cambia esa imagen vacía en los proyectos y plantillas guardados (si ya tiene imagen subida, la deja). Doble clic en un texto del frente lo cambia (`p.tablero.textos`, vacío = automático); la medida escrita a mano también cambia el tamaño de la caja. 

**F7c hecha (07-12-2026, 9eb1744):** «Exportar DXF para AutoCAD» agrega los frentes en la capa TABLERO (`dxfTableros` en js/lamina.js, con las piezas de `piezasTableros`): escala real en mm, 3 m a la derecha de la planta y alineados con su borde de arriba, 300 mm entre cajas, título sobre cada una. Rectángulos → POLYLINE cerrada, líneas → LINE, bornes → CIRCLE, textos → TEXT con su alineación y giro. Los textos cambiados a mano en el informe también salen. **Sigue F8.**

Hoy la página «Unilineal y tablero» trae la imagen vacía «Layout del tablero» (modelo.js, cerca de la línea 131). La reemplaza un bloque nuevo de informe, `tipo: 'tablero'`, en SVG y editable. Es lo mismo que la «Fase 3» de PENDIENTES.md.

- Va un frente por cada tablero de la topología: TG o TGyFV, TFV y TEV. El SmartGuard es un equipo, no un tablero. Si hay varios, van apilados o se eligen en las propiedades del bloque.
- Caja con doble línea y su medida arriba a la derecha («500X400X200mm», de la ficha; si falta, «----»). Referencia: el frente del ON 982.
- Rieles DIN con perforaciones y los equipos encima, en el orden del unilineal:
  - Riel 1: medidor o sensor (DDSU666 / DTSU666), el rótulo «EN ESTA BARRA SE CONECTA UNA PLANTA FOTOVOLTAICA» y el portafusible «FUSIBLE» (luz piloto).
  - Riel 2: «PLANTA FOTOVOLTAICA» sobre las protecciones FV (termomagnético + diferencial). En un TGyFV, además, «CONSUMOS» sobre las de consumo.
  - Riel 3: bornera o barra de tierra.
  - Cada protección lleva bajo su borne el mismo número del unilineal (①②③…).
- Ancho de cada equipo en módulos DIN de 18 mm:

  | Equipo | Módulos |
  |---|---|
  | Protección 1P / 2P / 4P | 1 / 2 / 4 |
  | Diferencial 2P / 4P | 2 / 4 |
  | Portafusible | 1 |
  | DDSU666 | 1 |
  | DTSU666 | 4 |

  Hay que confirmarlos con las fichas EMAT. Lo que falte en `equipos-emat.js` se edita en Configuración → Equipos y queda marcado «verificar».
- Si los equipos no caben en el ancho útil del riel, sale un aviso que sugiere la caja siguiente.
- Se exporta a PDF y a DXF, en mm y con su propia capa «TABLERO».

---

## F8 · Notas de obra automáticas

Las notas se generan como **sugerencias**: una lista con casillas en el panel del informe y de los planos. Solo se imprimen las marcadas. Van al bloque «INFORMACIÓN IMPORTANTE» o como texto con directriz.

- **Espacios libres** según `equipos-emat.js`: «Mínimo 40 cm de distancia muro–inversor», «Mínimo 40 cm de distancia inversor–tablero» (ON 978).
- **Anclaje según el techo**, con un dibujo esquemático propio en SVG (no imágenes de fabricantes). Es el punto 6 de PENDIENTES.md.
  - Mediterráneo, zinc y teja asfáltica: anclaje tipo L.
  - Teja chilena o de cemento: perno doble hilo.
  - Emballetado: SFS.
  - Losa: lastre o anclaje químico.
- **Bases:** «Bases ajustables de 10°–15°», solo si el bloque tiene bases. Depende del diseño de bases que va a hacer el usuario.
- **SmartGuard:** «Grabar prueba de conmutación y subirla al registro fotográfico de Nikola».
- **Reserva:** «Considerar espacio para otra batería», si se marca la reserva (punto 7 de PENDIENTES.md).
- **«IMPORTANTE»** en rojo, con una flecha a un punto de la foto, en cualquier página (punto 4 de PENDIENTES.md).

**F8a hecha (07-12-2026, eee8b41):** `js/notas-obra.js` sugiere las notas (espacio muro–inversor con el espacio a los lados del catálogo o 40 cm, inversor–tablero 40 cm, espacio arriba/abajo si el catálogo lo trae, anclaje por cubierta, SmartGuard, reserva de batería sin marcar). Selector «Tipo de cubierta» en cada techo (`r.tipoTecho`). Panel «Notas de obra» con casillas en el informe (`p.notasObra`). Campo `{NOTAS DE OBRA}` (vacío no imprime nada); la plantilla «Canalización y detalles» lo trae en «INFORMACIÓN IMPORTANTE» (las páginas guardadas no se tocan). Bases ajustables: fuera, hasta que el usuario diseñe las bases. 

**F8b hecha (07-12-2026, 748b698):** `js/anclajes.js` dibuja el corte esquemático de cada cubierta (anclaje L para mediterránea, zinc y asfáltica; perno doble hilo para teja chilena y de cemento; abrazadera SFS para emballetado; placa con anclaje químico o lastre para losa), con rótulos y guías, sin escala. Bloque «Detalle de anclaje» (cubierta del proyecto o elegida); reemplaza la imagen vacía «Detalle de anclaje» de «Canalización y detalles» (plantilla y páginas guardadas; en su lugar de la plantilla baja a y 52 para no quedar bajo la tabla). Bloque «IMPORTANTE con flecha»: texto rojo y flecha cuya punta se arrastra (`b.px`, `b.py`, relativa al bloque). Después (sin commit): en la plantilla «Canalización y detalles» las tablas PARÁMETROS PANEL e INVERSOR van lado a lado (apiladas no cabían, ~40 mm cada una) y «INFORMACIÓN IMPORTANTE» debajo, a lo ancho. **Parte 2 (F6–F8) terminada.**

---

## Arreglos de paso

1. **Avisos del panel del Unilineal.** Hoy salen 7 avisos ámbar seguidos. Quedan en uno solo, plegable: «La ficha y el dibujo no coinciden en 7 datos · se usa el dibujo». Adentro va el detalle y el botón «Actualizar la ficha con el dibujo», que cambia solo esos valores en `p.ficha` (no el Excel original).
2. **Empalme monofásico.** ON 959 muestra «2x40A» y los planos AutoCAD monofásicos dicen «1x40A». Si la ficha trae 2x40A, se respeta y aparece el aviso «Empalme monofásico con protección de 2 polos: verificar».
3. **Tierra de servicio.** Hoy sale «Evaflex 6 mm²»; debe salir con el formato de AutoCAD, «Evaflex 2x6mm² (N+T)», cuando la ficha no trae el detalle.

## Criterios de aceptación

1. TFV separado: 4 tramos en RESUMEN CANALIZACIÓN y DISTANCIAS (como ON 982). TGyFV: 3 (como ON 963). SmartGuard + batería + cargador: 7 (como ON 909). Lo mismo en el unilineal, las tablas y la Lámina 02.
2. Las rutas dibujadas que tocan dos equipos quedan con su tramo asignado solo.
3. La página «Unilineal y tablero» trae el frente del tablero dibujado, con la medida de la caja y las protecciones en el mismo orden y numeración del unilineal.
4. Las notas sugeridas salen con los datos del proyecto, y solo se imprimen las marcadas.
5. Los proyectos guardados antes de este cambio abren sin perder rutas ni datos.

## Preguntas abiertas (responder antes o durante F6)

- Conductor y calibre por defecto de cada tramo CA nuevo, cuando la ficha no los trae (hoy todo es 8,37 mm²).
- Si el «string más largo» de las tablas CC basta, o si se quiere una fila por MPPT.
- Medidas de caja disponibles para sugerir la siguiente (¿lista EMAT?).
- ~~Las filas de la ficha para TFV–TG y TG–TEV / TEV–Cargador~~: TFV – TG es la 258; TG – SAVE (326) se usa para TG – TEV o TG – Cargador; TEV – Cargador no tiene fila.

## Otros pendientes (no son de esta parte)

- Material en el rótulo de la canalización: «Conduit EMT 1xø32mm», curvas y cubicación (Fase 2 de PENDIENTES.md). Se cruza con los ductos de F6.
- Botón «Acotar bloque» y leyenda de colores en la planta (puntos 5 y 8 de PENDIENTES.md).
- Las páginas nuevas podrían tomar lo último elegido en el menú «Aa Letras». Hoy parten blancas y con la letra AutoCAD.
- Pasar las líneas de Figuras a una capa de canalización: sigue sin respuesta.
