# Plan: códigos de barra, carrito de venta y entradas de stock

Estado: **pendiente**, acordado el 09-12-2026. Nada de esto está implementado todavía.

## Decisiones

- Escaneo solo con la **cámara del celular**, por ahora sin lector físico.
- Una venta puede tener **varios productos** (carrito).
- Se quiere **sumar stock** fácilmente cuando llega mercadería.
- Se debe poder **vender sin código**, buscando por nombre.
- No hay impresora. Las etiquetas impresas quedan para más adelante.

## 1. Cambios en la hoja

- **Listado Repuestos:** columna nueva **L "Código de barras"**, al final para no mover fórmulas. Admite varios
  códigos por producto separados por coma (el mismo repuesto puede venir de distintos proveedores).
- **Ventas:** columna nueva **"N° venta"** para agrupar las líneas de una misma venta.
- **Pestaña nueva "Entradas":** Fecha, N°, Producto, Cantidad, Registrado por.

## 2. Escáner

- Vista de cámara con escaneo continuo; vibración o sonido en cada lectura.
- Android/Chrome: `BarcodeDetector` nativo. iPhone/Safari: librería ZXing cargada solo si hace falta.
- Formatos: EAN-13, EAN-8, UPC-A/E, Code128, Code39, QR.
- No contar doble el mismo código leído dos veces en menos de ~1,5 s.
- Requiere https (GitHub Pages lo cumple). En iPhone, la cámara dentro de la app instalada funciona desde iOS 14.3.

## 3. Vender con carrito (reemplaza la venta de a uno)

- Agregar productos escaneando o buscando por nombre.
- Por línea: cantidad (+/−) y precio editable (parte del precio promedio). Total abajo.
- **Confirmar venta:** releer el stock real de todos los productos involucrados, escribir todas las líneas en
  Ventas con el mismo N° de venta y descontar el stock, en un solo `batchUpdate`.
- Anular una línea o la venta completa (devuelve el stock).

## 4. Recibir mercadería (Entrada)

- Cada lectura suma 1; también se puede escribir la cantidad (por ejemplo +10).
- Confirmar: suma al stock y registra cada línea en la pestaña Entradas, en un solo `batchUpdate`.

## 5. Código desconocido (en venta y en entrada)

- **Asociar a un producto existente** buscándolo por nombre (así se van asociando los 110 productos con el uso).
- **Crear producto nuevo** con el código ya puesto.

## 6. Productos sin código de fábrica

- Botón **"Asociar código"** en el detalle de cada producto (abre la cámara).
- Opción **"Generar código propio"**: `R-001`, `R-002`, … para escribir con plumón en la caja o cajón; el buscador
  lo encuentra al escribirlo.
- Alternativas sin impresora: rollos de etiquetas con código correlativo ya impreso (se pegan y se asocian),
  o recortar el código del empaque del proveedor.
- El código identifica el tipo de producto, no cada unidad: basta una etiqueta por caja o cajón.

## Más adelante

- Imprimir etiquetas si se consigue impresora.
- Lector físico USB/Bluetooth (funciona como teclado; fácil de agregar).
