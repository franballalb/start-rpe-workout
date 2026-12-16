# START RPE — App Nativa iOS (SwiftUI + HealthKit + PDFKit)

App 100% nativa para iPhone (iOS 17+) con acceso directo a **Apple Salud / Apple Watch (HealthKit)**, **HealthHub estilo Bevel**, **Dieta en PDF (PDFKit)** y **Sobrecarga Progresiva RPE** con 2 perfiles independientes (**Perfil 1** y **Perfil 2 (Isa)**).

## Cómo abrirla e instalarla en tu iPhone desde tu Mac (3 pasos)

1. Clona o actualiza el repositorio en tu Mac:
   ```bash
   git clone https://github.com/franballalb/start-rpe-workout.git
   cd start-rpe-workout/ios
   ```
2. Genera y abre el proyecto en Xcode con 1 comando:
   ```bash
   bash setup.sh
   ```
3. En Xcode:
   - Selecciona el target **StartRPE** → pestaña **Signing & Capabilities**.
   - Elige tu **Team** (tu Apple ID personal o cuenta Apple Developer) y, si Xcode te lo pide, cambia el *Bundle Identifier* a algo único (ej. `com.tuapellido.startrpe`).
   - Conecta tu iPhone por USB, elígelo arriba como destino y pulsa **⌘R (Run)**.
   - *(Primera vez con Apple ID gratuito: en tu iPhone ve a **Ajustes → General → VPN y gestión de dispositivos** → confía en tu perfil de desarrollador.)*

## Permisos nativos incluidos
- **HealthKit:** lectura directa de entrenamientos del Apple Watch (incluyendo frecuencia cardiaca promedio/máxima y calorías activas), sueño (Profundo, REM, Core), HRV (SDNN), FC en reposo y pasos.
- **PDFKit:** lectura local y privada de cualquier dieta en PDF desde Archivos / iCloud Drive.
