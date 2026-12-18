// Configuración única para la web y para la app Android.
// Se edita aquí UNA vez y sirve para las dos versiones.
export const CONFIG = {
  // Base de datos compartida (Firebase Realtime Database). Ver README, paso 1.
  // Ejemplo: 'https://d-elevel-default-rtdb.europe-west1.firebasedatabase.app'
  // Si se deja vacío, la app funciona en MODO PRUEBA: guarda solo en este dispositivo.
  DB_URL: 'https://dlevel-reservas-default-rtdb.europe-west1.firebasedatabase.app',
  // Clave web de Firebase (Configuración del proyecto > General > Clave de API web).
  API_KEY: 'AIzaSyC8xkMTa1_Yhw01ZQE-vvT8p7Rba1g6dTQ',
  // Correo del administrador del local (el mismo que crees en Firebase Authentication).
  ADMIN_EMAIL: 'fullrecambios@gmail.com',
  // Dirección pública de la web y página de descargas del APK (para avisar de versiones nuevas).
  WEB_URL: 'https://dlevel-reservas.github.io/dlevel/',
  APK_URL: '',
  // Solo para pruebas automáticas; no tocar.
  AUTH_URL: 'https://identitytoolkit.googleapis.com',
  TOKEN_URL: 'https://securetoken.googleapis.com',
};
