# START RPE — Entrenamiento de Fuerza & Sobrecarga Progresiva (PWA)

Aplicación web progresiva (**PWA 100% offline**) para registrar rutinas de fuerza e hipertrofia con **dos perfiles independientes**, **catálogo compartido de 90 ejercicios sin duplicados**, motor inteligente de **sobrecarga progresiva basada en RPE** y **generador interactivo de variaciones de rutina**.

## Características principales

- **2 perfiles independientes** (`Perfil 1` en `lb` con `Beast Slayer`, `The Hybrid`, `The Hunter` y `Raider 2025`; `Perfil 2 (Isa)` en `kg` con `BL + U + L`, `BL + U + LA + SH` y `FullBody`) con historiales, rutinas y PR Scoreboard 100% aislados en **IndexedDB**.
- **Motor de progresión RPE**: Triple Progresión (reps → calidad/series → peso), Dynamic Double Progression por serie, Double Progression, Top Set + Back-offs 85% (Raider 12 semanas), Linear Periodization (10 sem / 6 sem), Cluster Sets (3–5 min), Retos cronometrados (30–40 / 30–50 reps), AMRAP, Myorep Match y freno de seguridad en RPE 10.
- **Herramientas Beast Slayer & Isa**: cronómetro de sesión (60–90 min), Modo Descarga puntual `-10%`, calidad técnica por serie (`Reps limpias`/`Técnica sucia`), calistenia lastrada (`BW + lastre`), auditoría de volumen de 7 puntos, enlaces de técnica y cardio Zona 2.
- **Generador interactivo (`✦ Generar Nueva Rutina`)**: crea variaciones personalizadas según días/semana, tiempo disponible, equipo disponible y enfoque muscular (incluyendo pérdida de grasa con supersets y FC alta).
- **Respaldo JSON** completo o por perfil individual.

## Instalación en celular (PWA)

- **Android (Chrome/Edge):** abre la URL publicada → **Ajustes → Instalar app en este dispositivo** (o menú `⋮` → *Instalar aplicación*).
- **iPhone / iPad (Safari):** abre la URL en **Safari** → botón **Compartir** → **Añadir a pantalla de inicio**.

## Desarrollo local

```bash
npm install
npm test
npm run dev
npm run build
```
