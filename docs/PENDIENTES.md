# Pendientes

Estado al 09-12-2026. Ya hecho: Unilineal parte 1 (F1–F5) y parte 2 (F6–F8: tramos según la configuración, frente del tablero en el informe y en el DXF, notas de obra, detalle de anclaje e «IMPORTANTE» con flecha), commits b479e21 → a6b9ded. Las decisiones están en `docs/DECISIONES-PASO0.md`.

## Por hacer

1. **Material en el rótulo de la canalización.** Material, diámetro y n.º de tubos por tramo (`rt.material`, `rt.diam`, `rt.nTubos`) con un catálogo `MATERIALES_DUCTO`; rótulo «Conduit EMT 1xø32mm»; curvas propuestas en giros de más de 30°; cajas de paso y de derivación que tocan la ruta; cubicación por material y diámetro, que también llena la tabla «Resumen canalización». Se cruza con los ductos A/B/C de cada tramo (`js/tramos.js`).
2. **Botón «Acotar bloque».** Largo y ancho del bloque, distancia a los bloques vecinos y al borde del techo más cercano (como el plano ON 957).
3. **Equipo «Reserva futura».** Rectángulo segmentado con texto (por ejemplo, «espacio para otra batería») y vista de frente de los equipos sobre rieles RUC (revisar `conjuntos.js`). La nota de obra «Considerar espacio para otra batería» ya existe, pero sin marcar.
4. **Leyenda de colores en la planta impresa.** Armada solo con lo que se usa en la hoja: CA artefactos, CA canalización, CA subterránea, CA medidor, CA tablero, CC artefactos, CC canalización, CC subterránea (segmentada) y CC panel fotovoltaico. Hoy la leyenda «Colores» está solo en la barra del editor.
5. **Letras de las páginas nuevas.** Que tomen lo último elegido en el menú «Aa Letras». Hoy parten blancas y con la letra AutoCAD.
6. **Barra estilo Photoshop, fase 2** (la fase 1 está en la rama `ui/barra-photoshop`):
   - Grupo **Modificar** con las variantes Mover, Copiar, Girar, Desfase, Simetría y Matriz.
   - **Auto-ruta string → inversor** como variante de Ruta.
   - **Área** y **Ángulo** como variantes de Medir.
   - **Bloquear capas** desde la lista de Capas (`E.bloqueadas` ya existe en el estado del editor y no se usa).
   - TODO de `estadoPaso()`: definir cuándo van en ámbar Ficha, Elementos, Paneles, Etiquetas e Informe (hoy solo verde o gris).
7. **Paso 10 rediseñado** (rama `ui/paso10-informe`), lo que quedó afuera:
   - Miniatura real de cada página en la lista (hoy es un rectángulo con la proporción de la hoja).
   - En una de cuatro corridas de la prueba automática la pestaña se colgó (hilo principal ocupado) mientras se achicaban y movían 13 bloques seguidos en una A1; no se repitió. Revisar si vuelve a pasar con ON 969.
   - Probar con un proyecto real (ON 969) en el navegador de siempre: la prueba se hizo con el proyecto de ejemplo.
8. **Biblioteca de detalles, fase 4: traer dibujos de AutoCAD en DXF** (fases 1–3 hechas el 23-12-2026: copiar/pegar bloques de paneles, biblioteca por secciones con duplicar/exportar/importar, editor de dibujo en `js/informe/editor-detalle.js`). Decidido con el usuario: el dibujo se trae como **archivo DXF** (en AutoCAD, BLOQUEDISC/WBLOQUE o «Guardar como» DXF) arrastrado a la ventana de detalles o al editor, y entra como figuras editables (líneas, polilíneas, arcos, círculos y textos). Queda por definir: unidades del DXF (mm) y cómo se ajusta a la hoja.
   - Guardado para el equipo: hoy los detalles propios quedan en el navegador y se pasan con Exportar/Importar `.json`. El usuario quiere que más adelante la app sea para todo el equipo y otros usuarios: llevarlos a un guardado compartido (cada uno ya tiene su id `dp-…`). Los definitivos que pase el usuario se dejan como predeterminados de la app.
9. **Muro de equipos** (`js/muro/`, etapas 1–4 hechas el 29-12-2026), lo que quedó afuera:
   - Emplazamientos que faltan: trifásico sin batería, batería sin SmartGuard, y SmartGuard con tablero FV separado. Hoy se arman a mano desde el más parecido.
   - Que el muro salga en el DXF.
   - Nombres de equipos encimados cuando la vista del informe es chica.
   - Batería de 3 módulos: no cabe bajo el inversor con 40 cm libres; falta un emplazamiento con la batería al lado.
   - Dos muros en L: supone muros a 90° y las holguras se miden siguiendo el muro; no avisa si un equipo de un muro choca con el fondo de otro en el rincón. Falta probarlo con una foto real.
10. **Cubicador en la app.** Operaciones tiene un cubicador en Excel que quiere incluir; el usuario lo va a compartir. Va después de que el diseño funcione bien. Ahí se ven también el margen y las tiras o rollos para pedir canalización.

## Esperan una decisión

- **Espacio libre de LC0 y MAP0** (35 cm a los lados, 30 arriba, 40 abajo): sale de los planos AutoCAD; verificar en el manual.
- **Bases de estructuras fijas y ajustables.** La primera versión (tipo de montaje con bases, anclajes y flecha «sube») se quitó por compleja. El usuario va a diseñarlas; no retomar sin su diseño. Dependen de esto: el **detalle de montaje** (corte lateral con el ángulo) y la nota de obra «Bases ajustables de 10°–15°».
- **Dibujos predeterminados de «Montaje y tipo de anclaje»** (`js/detalles.js`, sacados del DWG con `scripts/dwg/detalles.mjs`). Quedan tres preguntas abiertas: (1) dónde está la **estructura triangular** sobre base de hormigón y en qué caso se usa (¿losa o suelo?); hoy toda estructura muestra el corte A-A con bases ajustables; (2) qué **anclaje para losa** se usa; hoy queda el esquema propio (placa con anclaje químico); (3) **tablero monofásico**: el de 3 rieles (500 × 400 × 200) o el de 2 rieles (400 × 300 × 200), según la medida del tablero en la ficha; confirmar que esa regla sirve. La fase del SAVE sale de la potencia del cargador: más de 7,4 kW es SAVE tri.
  Desde dic. 2026 (DWG de esa fecha): una sola lista de anclajes por cubierta (dibujo de Ops y corte esquemático), cubierta PV-4, estructura coplanar, soporte L, y el bloque «Detalle constructivo» con línea de vida y pasillo técnico. Falta: dibujos propios del DWG para losa y para la estructura antiperforante sobre membrana (ON 938), que hoy solo está descrita en texto.
- **Líneas de Figuras a una capa de canalización:** sigue sin respuesta.
- **Tablas CC:** hoy llevan solo el string más largo; falta decidir si se quiere una fila por MPPT.
- **Medidas de caja de tablero** disponibles para sugerir la siguiente cuando las protecciones no caben (¿lista EMAT?).

## Al final

- **Normas y restricciones:** se revisan todas juntas (ver los pendientes de `docs/NORMAS.md`).
- **Equipos:** completar los datos que faltan en `docs/EQUIPOS-EMAT.md` (espacios libres de 4 familias de inversores, cargadores Wallbox, Tesla y EVA, tableros IP65 y fichas Canadian y M5).
- **Pruebas:** falta el `.nikola.json` de ON 959 para probar las configuraciones.
