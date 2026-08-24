# Clima Electricidad - Galería y Panel Admin

Este proyecto es un panel de galería independiente pensado para integrarse después en el sitio principal "Clima y Electricidad".

Características
- Panel de administración (login con Firebase Auth) para subir imágenes y videos a Firebase Storage.
- Metadatos guardados en Firestore (colección `media`).
- Controles de acceso: solo usuarios listados en la colección `admins/{uid}` con `isAdmin: true` pueden subir.
- Modo demo: si no pegas la configuración de Firebase (js/firebase-config.js), la galería usa `media.json` para pruebas locales.

Archivos principales
- admin.html — panel de administración (login + subida).
- gallery.html — galería pública.
- js/firebase-loader.js — detecta firebase-config.js e inicializa Firebase o activa demo.
- js/admin.js — lógica del panel (login, verificación admin, subida, metadata).
- js/gallery.js — lógica para leer y mostrar la galería (Firestore o media.json).
- js/firebase-config.js.example — ejemplo de configuración de Firebase (NO incluir tus claves reales aquí).
- css/gallery.css — estilos.
- firebase.rules — ejemplo de reglas para Storage y Firestore.
- media.json — datos de demo para probar sin Firebase.

Uso rápido (local)
1. Clona el repo.
2. Sirve la carpeta con un servidor estático, por ejemplo:

```bash
python -m http.server 8000
