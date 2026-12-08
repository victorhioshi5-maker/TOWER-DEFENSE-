# Age of Defenders: Demon Souls

RPG móvil de **defensa lateral (side-scroller + tower defense)** con estética anime, inspirado en GrandChase Mobile. Defiende el Núcleo de Drearia frente a oleadas de demonios a lo largo de las **24 fases del Capítulo 1: Ciudad**, con **12 Defensores** jugables, **5 dificultades**, gacha con pity, multi-perfil local y panel admin.

Construido con **Next.js 16 (App Router) + React 19 + Canvas 2D**, export 100% estático (`output: 'export'`), sin backend. El guardado es `localStorage` multi-perfil con una capa de repositorio preparada para conectar **Supabase** después.

---

## Características

- **Acción side-scroller estilo GrandChase Mobile**: el mapa se desplaza en horizontal con cámara que sigue a tu héroe. Avanzas zona por zona limpiando oleadas, con salto y ataque aéreo, combo ×3 con empuje e hit-stop, esquiva/parry perfecto, 2 habilidades y Burst. El Núcleo queda atrás: si los demonios que se te escapan lo alcanzan, lo atacan — avanzar a interceptar es parte de la estrategia. Cada oleada marca una "zona" nueva en el mapa y la última trae al jefe de la fase con barra de salud propia.
- **24 fases de la Ciudad** con corrupción demoníaca progresiva (cielo, grietas, portales, niebla y partículas cambian según fase y oleada). Cada fase tiene nombre, jefe y número de oleadas propio.
- **5 dificultades**: Fácil (3 héroes), Intermedio (4), Difícil (5), Pandemónium (6–7) y **Desastre (6–7 y todos los enemigos son jefes finales)**.
- **12 Defensores** con arma, elemento(s), Burst único y árbol de habilidades de 3 ramas × 3 nodos: Alise, Aria, Erian, Elian, Nova, Lucia, Dhan, Yuri, Jauren, Seres, Alucia y Mercireless.
- **Mejoras entre oleadas**: pausa táctica para elegir 1 de 3 mejoras del héroe activo; los aliados automáticos reciben +6% ATK/HP por oleada.
- **Recompensas**: 1–3 estrellas según la vida restante del Núcleo, **1,500–2,400 de oro base** y **2–4 rubíes blancos** por victoria (multiplicados por dificultad), más el **bonus de primera victoria (+10,000 oro y +150 rubíes)**.
- **Gacha**: 2,000 rubíes por tirada, **+10 pity por tirada, máximo 50** (héroe garantizado al llegar a 50 y el pity se reinicia). Entrega héroes, skins/formas o recursos.
- **Multi-perfil local**: cada jugador (tú y tus hermanos) tiene su propio oro, rubíes, pity, héroes, skins, escuadrón y progreso, sin pisarse.
- **Panel Admin** (perfiles creados con el modo Admin): suma rápida de recursos, pity 0–50 en pasos de 10, desbloqueo de los 12 héroes y todas las skins, salto directo a cualquiera de las 24 fases × 5 dificultades, invencibilidad y **matar oleada al instante** (botón MATAR en el HUD).
- **Controles táctiles**: joystick virtual izquierdo, botones ATK/ESQ/S1/S2/BURST a la derecha y cambio de héroe tocando su retrato. Teclado en escritorio: `WASD` mover, `J` atacar (combo ×3 con empuje), `L` saltar (con ataque aéreo), `K` esquivar/parry, `Q`/`E` habilidades, `Espacio` Burst, `1–7` cambiar héroe, `P` pausa.

---

## Requisitos

- Node.js 20+ (recomendado 22)
- npm 10+

## Desarrollo local

```bash
npm install
npm run dev        # http://localhost:3000
```

Otros scripts:

```bash
npm run build      # build de producción estático en ./out
npm run typecheck  # verificación de TypeScript
```

El build de producción es un sitio estático en `out/` (`next.config.mjs` usa `output: 'export'` e `images: { unoptimized: true }`). Puedes servirlo con cualquier servidor estático:

```bash
npx serve out
```

## Estructura del proyecto

```
app/
  page.tsx            # Pantalla de título + gestión de perfiles
  hub/page.tsx        # Mapa de 24 fases + dificultades + recursos
  squad/page.tsx      # Escuadrón, skins y detalle de héroes
  gacha/page.tsx      # Invocación con pity 0–50
  game/page.tsx       # Pantalla de combate (monta GameClient)
  admin/page.tsx      # Panel Admin
  globals.css         # Estilo UI completa (móvil primero)
components/
  game/GameClient.tsx # HUD táctil, overlays, teclado, joystick
  game/Joystick.tsx   # Joystick virtual de puntero
  ui/TopBar.tsx       # Barra superior de recursos
lib/
  data.ts             # 12 héroes, elementos, 24 fases, dificultades, gacha
  save.ts             # Multi-perfil localStorage (adaptador para Supabase)
  game-engine.ts      # Motor Canvas: combate, IA, oleadas, Bursts, recompensas
  game-render.ts      # Dibujo: ciudad corrupta, núcleo, héroes, demonios, FX
  game-types.ts       # Tipos de runtime y mejoras
public/assets/characters/*.png   # 36 retratos (12 héroes + 24 skins)
tools/generate_portraits.py      # Generador de retratos (Python + Pillow)
.github/workflows/ci.yml         # CI: typecheck + build estático + artifact
```

Los retratos se pueden regenerar con:

```bash
pip install pillow
python3 tools/generate_portraits.py
```

## Subir el proyecto a tu repositorio de GitHub

### Opción A — Interfaz web (sin comandos)

1. Comprime el proyecto (sin `node_modules`, `.next`, `out`) en `age-of-defenders-demon-souls.zip`.
2. Entra a <https://github.com/new> y crea un repositorio nuevo (público o privado).
3. En la página del repo vacío, pulsa **“uploading an existing file”**, arrastra el **contenido** de la carpeta del proyecto (no el `.zip`), espera a que cargue y pulsa **Commit changes**.
4. GitHub Actions ejecutará automáticamente el workflow `.github/workflows/ci.yml` (typecheck + build). Revísalo en la pestaña **Actions**.

### Opción B — Línea de comandos

```bash
cd age-of-defenders
git init
git add .
git commit -m "Age of Defenders: Demon Souls v1.0"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

> Consejo: si el repo ya existe con commits, usa `git pull --rebase origin main` antes del push.

### Publicar en GitHub Pages (opcional)

El export estático en `out/` es directamente publicable. La forma más rápida es usar el artifact que genera el CI o añadir un workflow de Pages con `actions/upload-pages-artifact` apuntando a `out`. Recuerda configurar `basePath` en `next.config.mjs` si el sitio se sirve en `usuario.github.io/repo/`.

---

## Empaquetar en Android (Capacitor)

```bash
# 1. Instalar Capacitor
npm install @capacitor/core @capacitor/cli @capacitor/android

# 2. Configuración mínima (capacitor.config.json)
cat > capacitor.config.json <<'JSON'
{
  "appId": "com.drearia.ageofdefenders",
  "appName": "Age of Defenders",
  "webDir": "out",
  "android": { "allowMixedContent": false }
}
JSON

# 3. Build estático + proyecto Android
npm run build
npx cap add android
npx cap sync android

# 4. Abrir en Android Studio y generar el APK/AAB
npx cap open android
# En Android Studio: Build > Build Bundle(s)/APK(s) > Build APK(s)
```

Notas móviles:

- `out/` es el directorio web que Capacitor empaqueta (por eso `webDir: "out"`).
- El juego es offline: no necesita permisos de red.
- La orientación recomendada es horizontal; el juego muestra un aviso de “Gira tu móvil” en vertical. Puedes forzar `landscape` en `android/app/src/main/AndroidManifest.xml` con `android:screenOrientation="landscape"` en la activity principal.

## Conectar Supabase (más adelante)

El guardado pasa por la interfaz `SaveRepository` en `lib/save.ts`. Para migrar a la nube:

1. Implementa `SupabaseRepository` con la misma interfaz (`read()`/`write()`).
2. Cambia `getRepository()` para devolverlo (y sincroniza tras cada mutación).
3. Guarda las claves en `.env.local` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) — nunca en el repo (`.gitignore` ya excluye `.env*`).

El esquema (`SaveData`/`Profile`) es el contrato directo para una tabla `profiles` con `data jsonb`.

---

## Balance rápido de referencia

| Dificultad | Héroes | HP enemigo | ATK enemigo | Recompensas |
| --- | --- | --- | --- | --- |
| Fácil | 3 | ×0.8 | ×0.8 | ×1.0 |
| Intermedio | 4 | ×1.0 | ×1.0 | ×1.15 |
| Difícil | 5 | ×1.25 | ×1.3 | ×1.35 |
| Pandemónium | 6–7 | ×1.55 | ×1.55 | ×1.6 |
| Desastre | 6–7 (todo jefes) | ×1.8 | ×1.8 | ×1.9 |
