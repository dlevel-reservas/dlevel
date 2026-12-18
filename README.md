# D´ELEVEL · Reserva de mesas (web + app Android, un solo código)

Una única carpeta de código (`src/`) genera las dos versiones:

```
src/  ──► npm run build ──► www/ ──┬──► Web (GitHub Pages / PWA instalable)
                                   └──► Capacitor ──► APK de Android (el código va DENTRO del APK)
```

- `src/app.js`: pantallas (cliente y panel del local). **Mismo archivo en web y Android.**
- `src/db.js`: base de datos y sincronización. **Misma capa en web y Android.**
- `src/config.js`: la única configuración (base de datos, correo del admin, enlaces).
- `android/`: proyecto nativo de Capacitor (no hace falta tocarlo).
- `database.rules.json`: reglas de seguridad de la base de datos.
- `.github/workflows/build.yml`: al subir cambios, publica la web y compila el APK solo.
- `scripts/test-sync.mjs`: prueba automática de sincronización (`npm test`).

## Cómo se sincroniza (web y app usan la misma base de datos)

Firebase Realtime Database (plan gratuito). Cada mesa tiene una clave única `FECHA_MESA`.
La reserva se guarda en **una sola operación atómica**: o se guarda completa o no se guarda.
Si dos personas pulsan "Reservar" a la vez en la misma mesa, el servidor rechaza a la segunda
(no hay duplicados) y la app le avisa. Los cambios llegan al resto de dispositivos en tiempo
real (conexión abierta) y, como red de seguridad, cada 20 s y al volver la conexión.
Si no hay conexión, la app lo dice y **no finge** que ha guardado.

Privacidad: el público solo ve qué mesas están ocupadas y cuántas personas (sin nombres ni
teléfonos). Los datos personales solo los lee el administrador con su correo y contraseña.

## Puesta en marcha (una sola vez)

### 1. Crear la base de datos gratuita
1. Entra en https://console.firebase.google.com con una cuenta de Google y crea un proyecto (sin Analytics).
2. **Build > Realtime Database > Crear base de datos** (región Bélgica `europe-west1`, modo bloqueado).
3. **Build > Authentication > Comenzar > Correo/contraseña > Activar.**
4. En Authentication > Usuarios, **Añadir usuario**: el correo y la contraseña con los que entrará el local al panel.
5. En ⚙ Configuración del proyecto > General, copia la **Clave de API web**. No le pongas restricción de "referrer HTTP" (rompería la app Android).

### 2. Reglas de seguridad
Abre `database.rules.json`, sustituye las 4 veces `CAMBIA_ESTO_POR_EL_CORREO_DEL_ADMIN` por el
correo del paso 1.4, y pega el contenido en Realtime Database > pestaña **Reglas** > Publicar.

### 3. Configurar el código
En `src/config.js` rellena `DB_URL` (la dirección que aparece arriba en Realtime Database), `API_KEY`
y `ADMIN_EMAIL`. Si dejas `DB_URL` vacío, la app arranca en **modo prueba**: guarda solo en ese
dispositivo y lo avisa con un cartel amarillo.

### 4. Subir a GitHub
Sube esta carpeta al repositorio de la web (rama `main`). En el repositorio:
**Settings > Pages > Source: GitHub Actions.**

### 5. Firma del APK (para que se pueda actualizar)
Con el archivo `CLAVE-DE-FIRMA-LEER.txt` que se te entrega aparte, crea en
**Settings > Secrets and variables > Actions** los 4 secretos que indica
(`ANDROID_KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`).
Sin ellos se genera igualmente un APK, pero cada versión tendría una firma distinta y habría
que desinstalar la anterior antes de instalar la nueva.

### 6. Publicar
Cada subida a `main` ejecuta el flujo (pestaña **Actions**, unos 5-8 min):
- La web se actualiza en la misma dirección de siempre.
- El APK aparece en **Releases > último** (`DELEVEL.apk`). Se descarga e instala en Android
  (permitir "instalar apps de orígenes desconocidos" para el navegador).

## Cómo actualizar en el futuro
Edita solo `src/` (o `src/config.js`), sube los cambios y listo: web y APK salen del mismo código.
- **Web:** los usuarios reciben la versión nueva al abrirla (el service worker la recoge).
- **Android:** la app instalada avisa con un cartel "Hay una versión nueva" (necesita `APK_URL` en
  `config.js`, p. ej. `https://github.com/USUARIO/REPO/releases/latest`) y se instala el APK nuevo encima.
- Precios, personas incluidas, aforo, nombres de mesa y bebidas **no necesitan publicar nada**:
  se cambian en el panel del local y llegan al instante a web y app.

## Trabajar en local
```bash
npm install
npm run build        # crea www/
npm test             # prueba web+app contra un servidor simulado
npm run sync         # build + copia a android/
npx cap open android # abre Android Studio si algún día quieres compilar a mano
```

## Límites que conviene conocer
- Los pagos (Bizum/transferencia) no se verifican en la app: el local comprueba el banco y marca "pagada".
- Cualquiera puede crear una reserva (es una web pública); el local puede anularla. Si hubiera abusos,
  se puede exigir verificación por teléfono con Firebase Authentication.
- El servidor garantiza que no haya dos reservas en la misma mesa. El aforo de 290 y las mesas
  bloqueadas se comprueban en la app, no en el servidor; en un choque de último segundo podrían
  pasarse unas pocas personas y el local lo ve en el panel.
- Datos personales (nombre, teléfono): informa al cliente y borra las reservas antiguas cuando ya no hagan falta (RGPD).
- iPhone: no hay APK; se usa la web y "Añadir a pantalla de inicio".
