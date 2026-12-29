# Horas Leo

App Android para apuntar turnos y estimar la nómina. La web está en `www/` y Capacitor la empaqueta.
Este repositorio es público: no guardes nóminas ni datos personales.

## Tests

    npm test

## Publicar una versión

1. Cambia la versión en `www/version.js` y `package.json`, y ejecuta `npm install --package-lock-only`.
2. `npm test`
3. `npx cap sync android`
4. Desde `android/`: `gradlew.bat assembleDebug` (usa el JDK de Android Studio como `JAVA_HOME`).
5. Copia `android/app/build/outputs/apk/debug/app-debug.apk` a `dist/Horas-Leo.apk`.
6. Comprueba la firma: `apksigner verify --print-certs dist/Horas-Leo.apk`
   debe dar SHA-256 `e942f941462e12ed3d321bf72969f6b7df90dd81bc85ac4ed6b52b33ba29368b`.
7. Commit, `git push`, y `gh release create vX.Y.Z dist/Horas-Leo.apk --target master`.

## La clave de firma

El APK se firma con `~/.android/debug.keystore` del PC donde se compila. Android solo actualiza
la app si la firma es la misma: con otra clave habría que desinstalar y **se perderían los datos**.
En un PC nuevo, copia antes esa clave (hay una copia en `Documentos/Respaldo firma Horas Leo`;
guarda otra fuera del PC). Nunca la subas al repositorio.
