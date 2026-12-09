# Inventario Narciso (PWA)

App web instalable para ver y editar el inventario de repuestos que vive en la hoja de Google Sheets
"lista_narciso". No tiene servidor ni base de datos propia: lee y escribe directo en la hoja con la
cuenta de Google de quien inicia sesión.

## Quién puede usarla

El acceso lo controla el botón **Compartir** de la hoja (cuenta titular):

- **Lector:** ve inventario, ventas y resumen; no puede guardar cambios.
- **Editor:** además vende, anula ventas, agrega y edita productos.
- **Sin acceso:** la app muestra "Tu cuenta no tiene acceso a la hoja".

## Qué hace con la hoja

| Acción | Cambios en la hoja |
|---|---|
| Vender | Agrega una fila en la pestaña **Ventas** y descuenta la cantidad en "Listado Repuestos" (columna G), en un solo paso |
| Anular venta | Borra la fila de Ventas y devuelve la cantidad al stock |
| Agregar producto | Inserta una fila antes de TOTAL GENERAL con N° siguiente y las fórmulas de promedio y subtotal |
| Editar producto | Cambia categoría, nombre, precios y cantidad; reescribe las fórmulas de esa fila |
| Pasar a Ventas | Mueve las ventas anotadas a mano en las columnas I–K a la pestaña Ventas y descuenta el stock |

La pestaña **Ventas** se crea sola la primera vez que se vende. Antes de cada cambio la app relee la fila
para no pisar ediciones hechas por otra persona.

## Probar en el Mac (modo demo)

Con `clientId` vacío en `config.js` la app usa datos de ejemplo y no toca la hoja real.

```sh
cd ~/code/narciso-inventario
python3 -m http.server 8765 --bind 127.0.0.1
# abrir http://127.0.0.1:8765
```

## Puesta en marcha con la hoja real

1. **Proyecto de Google Cloud / Firebase** (con la cuenta que administrará la app):
   - Crear un proyecto en https://console.firebase.google.com (o https://console.cloud.google.com).
   - En Google Cloud → *APIs y servicios* → *Biblioteca*, activar **Google Sheets API**.
2. **Pantalla de consentimiento OAuth** (*APIs y servicios* → *Pantalla de consentimiento*):
   - Tipo **Externo**, nombre "Inventario", correo de soporte.
   - Permisos: `.../auth/spreadsheets`, `openid`, `email`.
   - Dejarla en modo **Prueba** y agregar como *usuarios de prueba* las cuentas que usarán la app
     (hasta 100). Así no hace falta verificar la app con Google.
3. **ID de cliente** (*Credenciales* → *Crear credenciales* → *ID de cliente de OAuth* → *Aplicación web*):
   - *Orígenes de JavaScript autorizados:* `http://localhost:8765` (pruebas) y la dirección pública
     (por ejemplo `https://inventario-narciso.web.app`).
   - Copiar el ID (`….apps.googleusercontent.com`) en `clientId` de `config.js`.
4. **Publicar** (Firebase Hosting):
   ```sh
   npm i -g firebase-tools
   firebase login
   firebase init hosting   # carpeta pública: .  — no es SPA — no sobrescribir index.html
   firebase deploy
   ```
5. En el celular abrir la dirección y elegir **Instalar app** (Android/Chrome) o
   **Compartir → Agregar a inicio** (iPhone/Safari).

El ID de cliente no es secreto: puede quedar en el código publicado. No hay contraseñas ni claves en la app.

## Archivos

- `index.html`, `styles.css`, `app.js`: la app.
- `config.js`: ID de la hoja, nombres de pestañas e ID de cliente.
- `sw.js`, `manifest.webmanifest`, `icons/`: lo que la hace instalable.
- `tools/make_icons.py`: regenera los íconos.

Al publicar una versión nueva, subir el número de `CACHE` en `sw.js` para que los celulares la tomen.
