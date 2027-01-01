import XCTest
@testable import StartRPE

final class StartRPETests: XCTestCase {
    func testProgressionEngineTripleAndDDPAndRpe10Brake() {
        let ex = SeedData.baseExerciseCatalog.first { $0.id == "ex-flat-press" }
        let reTriple = RoutineExercise(
            id: "re-1",
            exerciseId: "ex-flat-press",
            customLabel: nil,
            order: 1,
            progression: ProgressionConfig(
                kind: .tripleProgression,
                minSets: 3,
                maxSets: 4,
                minReps: 6,
                maxReps: 10,
                targetRpe: 8.5,
                requireCleanReps: true
            ),
            weightIncrement: 5,
            initialWeightKg: nil,
            initialWeightLb: 185,
            restSeconds: 150
        )

        let now = Date()
        let cleanMaxSets = (1...3).map { i in
            SetLog(id: "s\(i)", routineExerciseId: "re-1", exerciseId: "ex-flat-press", setIndex: i, type: .working, weight: 185, reps: 10, rpe: 8.5, repQuality: .clean, completedAt: now)
        }
        let recAddSet = ProgressionEngine.evaluate(routineExercise: reTriple, exercise: ex, unit: .lb, rpeTolerance: 0.5, sessionDeload: false, recentSessions: [cleanMaxSets])
        XCTAssertEqual(recAddSet.action, .increaseSets)
        XCTAssertEqual(recAddSet.suggestedSets, 4)

        let rpe10Sets = [
            SetLog(id: "s1", routineExerciseId: "re-1", exerciseId: "ex-flat-press", setIndex: 1, type: .working, weight: 185, reps: 10, rpe: 10.0, repQuality: .clean, completedAt: now)
        ]
        let recBrake = ProgressionEngine.evaluate(routineExercise: reTriple, exercise: ex, unit: .lb, rpeTolerance: 0.5, sessionDeload: false, recentSessions: [rpe10Sets])
        XCTAssertEqual(recBrake.action, .hold)

        let recDeload = ProgressionEngine.evaluate(routineExercise: reTriple, exercise: ex, unit: .lb, rpeTolerance: 0.5, sessionDeload: true, recentSessions: [cleanMaxSets])
        XCTAssertEqual(recDeload.action, .deload)
        XCTAssertEqual(recDeload.suggestedWeight, 165)
    }

    func testDietPDFParserHandlesDietaDiciembreSMAE() {
        let text = """
        FRAN BALLESTEROS 04 DICIEMBRE 26
        Ln. Mariel Espinosa Solis
        Objetivo: CONTROL DE GRASA 2,150 KCAL | Duración: 4 semanas
        Turno v f C P G ENTRE HORAS:
        1 2 1 2 4 2 6:00 – 10:00
        2 1 1 3 1 11:00 – 13:00
        3 2 3 5 4 2:00 -4:00
        4 1 3 1 5:00 – 7:00
        5 2 3 5 3 Máx 10:00pm
        DESAYUNO:
        Claras 1 tz con vegetales
        COLACIÓN:
        1 Scoop proteína SF + creatina
        COMIDA:
        OPCIONES de Proteína: 200g en peso crudo
        COLACION:
        1 tz frutos rojos
        Cena:
        200g pescado
        + 1 SCOOP DE CASEINA ANTES DE DORMIR
        ESTUDIOS: ENERO 4: GLUCOSA, INSULINA 25 HIDROXI VITAMINA D
        SUPLEMENTOS:
        CREATINA 7.5g
        PROTEINA SF
        ANTROPOMETRIA
        CINTURA CM 96.5
        CUAD. 80
        INDICACIONES:
        Agua: 2 a 3 litros de agua natural al día
        """

        let plan = DietPDFParser.parse(text: text, profileId: SeedData.profile1Id, fileName: "Dieta_Diciembre.pdf")
        XCTAssertEqual(plan.targetCalories, 2150)
        XCTAssertEqual(plan.goalType, .fatLoss)
        XCTAssertEqual(plan.meals.count, 5)
        XCTAssertEqual(plan.supplements.count, 2)
        XCTAssertEqual(plan.waterTargetLiters, 2.5)
        XCTAssertEqual(plan.anthropometry?.waistCm, 96.5)
        XCTAssertTrue(plan.macrosEstimatedFromEquivalents)
    }

    func testHealthCoachBevelFatigueAndDeloadRecommendation() {
        let now = Date()
        let cal = Calendar.current
        let d0 = DateKeyFormatter.localDateKey(from: now)
        let d1 = DateKeyFormatter.localDateKey(from: cal.date(byAdding: .day, value: -1, to: now)!)
        let d2 = DateKeyFormatter.localDateKey(from: cal.date(byAdding: .day, value: -2, to: now)!)
        let profile = SeedData.createInitialDatabase(now: now).profiles[0]
        let diet = SeedData.createDietaDiciembre(profileId: profile.id, now: now)

        let health = [
            DailyHealthRecord(id: "h0", profileId: profile.id, dateKey: d0, sleepDurationMinutes: 300, restingHeartRate: 62, hrvMs: 46, waterLiters: 0.5, updatedAt: now),
            DailyHealthRecord(id: "h1", profileId: profile.id, dateKey: d1, sleepDurationMinutes: 450, restingHeartRate: 54, hrvMs: 66, updatedAt: now),
            DailyHealthRecord(id: "h2", profileId: profile.id, dateKey: d2, sleepDurationMinutes: 450, restingHeartRate: 54, hrvMs: 66, updatedAt: now),
        ]
        let heavySession = WorkoutSession(
            id: "s1",
            profileId: profile.id,
            routineId: "r1",
            routineDayId: "d1",
            routineDayName: "Día 1",
            startedAt: now.addingTimeInterval(-86400),
            completedAt: now.addingTimeInterval(-82800),
            unit: .lb,
            sets: (1...12).map { i in
                SetLog(id: "set\(i)", routineExerciseId: "re1", exerciseId: "bench_press", setIndex: i, type: .working, weight: 185, reps: 8, rpe: 9.4, completedAt: now)
            }
        )

        let report = HealthCoachEngine.evaluate(
            profile: profile,
            dailyHealth: health,
            watchWorkouts: [],
            sessions: [heavySession],
            activeDiet: diet,
            activeDay: nil,
            now: now
        )

        XCTAssertEqual(report.readinessLevel, .recover)
        XCTAssertTrue(report.suggestDeload)
        XCTAssertEqual(report.targetStrainMin, 15)
        XCTAssertEqual(report.targetStrainMax, 35)
    }

    @MainActor
    func testAppStoreProfileIsolationWatchAutoLinkingAndDietAdherence() {
        let store = AppStore(inMemory: true)
        XCTAssertEqual(store.activeProfile.id, SeedData.profile1Id)
        XCTAssertNotNil(store.activeDietPlan)

        // Guarda una sesión hoy en Perfil 1 y luego importa demo Apple Watch
        let routine = store.activeRoutine!
        let day = store.activeDay!
        let firstEx = day.exercises[0]
        store.saveWorkoutSession(
            day: day,
            routine: routine,
            sets: [
                SetLog(id: "set-1", routineExerciseId: firstEx.id, exerciseId: firstEx.exerciseId, setIndex: 1, type: .working, weight: 225, reps: 6, rpe: 8.5, completedAt: Date())
            ],
            elapsedSeconds: 3600
        )
        store.toggleMeal("meal-1")
        store.adjustWater(by: 1.5)
        store.loadDemoWatchData()

        // Debe vincularse automáticamente y conservar adherencia de dieta
        XCTAssertEqual(store.profileWatchWorkouts.count, 1)
        XCTAssertEqual(store.profileWatchWorkouts[0].linkedSessionId, store.profileSessions[0].id)
        XCTAssertEqual(store.todayHealthRecord?.completedMealIds, ["meal-1"])
        XCTAssertEqual(store.todayHealthRecord?.waterLiters, 1.5)

        // Cambiar a Perfil 2 (Isa) debe estar 100% aislado
        store.switchProfile(to: SeedData.profile2Id)
        XCTAssertEqual(store.profileSessions.count, 0)
        XCTAssertEqual(store.profileWatchWorkouts.count, 0)
        XCTAssertNil(store.activeDietPlan)
        XCTAssertEqual(store.profileInBodyScans.count, 0)
    }

    func testInBodyParserHandlesLookinBody120SpanishOCR() {
        let ocrText = """
        InBody  LookinBody 120
        ID 011020-1fba  Altura 177cm  Edad 26  Sexo Masculino
        Fecha / hora del test  2026.11.04. 12:47
        Análisis de Composición Corporal
        Agua Corporal Total (L)  43.1  (38.8~47.4)
        Proteínas (kg)  11.8  (10.4~12.7)
        Minerales (kg)  3.99  (3.59~4.38)
        Masa Grasa Corporal (kg)  10.2  (8.3~16.5)
        Peso (kg)  69.1  (58.6~79.3)
        Análisis de Músculo - Grasa
        MME Masa de Músculo Esquelético (kg)  33.6  (29.5~36.1)
        IMC Índice de Masa Corporal (kg/m²)  22.1
        PGC Porcentaje de Grasa Corporal (%)  14.7
        Puntuación InBody  80 /100 puntos
        Control de Peso
        Peso Ideal  69.1 kg
        Control de Peso  0.0 kg
        Control de Grasa  0.0 kg
        Control de Músculo  0.0 kg
        Parámetros de Investigación
        Tasa Metabólica Basal  1643 kcal (1511~1765)
        Relación Cintura-Cadera  0.88 (0.80~0.90)
        Nivel de Grasa Visceral  3 (1~9)
        Grado de Obesidad  100 % (90~110)
        """

        let scan = InBodyParser.parse(text: ocrText, profileId: SeedData.profile1Id)
        XCTAssertEqual(scan.dateKey, "2026-11-04")
        XCTAssertEqual(scan.inBodyScore, 80)
        XCTAssertEqual(scan.weightKg, 69.1, accuracy: 0.05)
        XCTAssertEqual(scan.skeletalMuscleMassKg, 33.6, accuracy: 0.05)
        XCTAssertEqual(scan.bodyFatMassKg, 10.2, accuracy: 0.05)
        XCTAssertEqual(scan.bodyFatPercent, 14.7, accuracy: 0.05)
        XCTAssertEqual(scan.bmi ?? 0, 22.1, accuracy: 0.05)
        XCTAssertEqual(scan.bmrKcal, 1643)
        XCTAssertEqual(scan.visceralFatLevel, 3)
        XCTAssertEqual(scan.waistHipRatio ?? 0, 0.88, accuracy: 0.01)
        XCTAssertEqual(scan.obesityDegreePct, 100)
        XCTAssertEqual(scan.totalBodyWaterL ?? 0, 43.1, accuracy: 0.05)
        XCTAssertEqual(scan.proteinKg ?? 0, 11.8, accuracy: 0.05)
        XCTAssertEqual(scan.mineralsKg ?? 0, 3.99, accuracy: 0.02)
        XCTAssertEqual(scan.idealWeightKg ?? 0, 69.1, accuracy: 0.05)
    }

    func testInBodyParserHandlesRealLookinBody120TwoColumnLayoutWithBarScales() {
        // Simula exactamente la salida espacial de 2 columnas + escalas de barras de la hoja real 2026.12.04
        let ocrText = """
        ID  Altura  Edad  Sexo  Fecha / hora del test
        050819-1  177cm  26  Masculino  2026.12.04. 13:22
        [COL_DERECHA]
        Puntuación InBody
        78/100 Puntos
        Control de Peso
        Peso Ideal  70.5 kg
        Control de Peso  - 3.0 kg
        Control de Grasa  - 3.0 kg
        Control de Músculo  0.0 kg
        Parámetros de Investigación
        Masa de Músculo Esquelético  34.1 kg  ( 29.5~36.1 )
        Tasa Metabólica Basal  1663 kcal  ( 1584~1854 )
        Relación Cintura-Cadera  0.90  ( 0.80~0.90 )
        Nivel de Grasa Visceral  5  ( 1~9 )
        Grado de Obesidad  107 %  ( 90~110 )
        [COL_IZQUIERDA]
        Análisis de Composición Corporal
        Cantidad total de agua en el cuerpo  Agua Corporal Total  (L)  43.8 ( 38.8~47.4 )
        Para producir los músculos  Proteínas  (kg)  12.0 ( 10.4~12.7 )
        Para fortalecer los huesos  Minerales  (kg)  4.14 ( 3.59~4.38 )
        Para almacenar el exceso de energía  Masa Grasa Corporal  (kg)  13.6 ( 8.3~16.5 )
        La suma de lo anterior  Peso  (kg)  73.5 ( 58.6~79.3 )
        Análisis de Músculo-Grasa
        Peso (kg)  55  70  85  100  115  130  145  160  175  190  205 %
        73.5
        MME (kg)  70  80  90  100  110  120  130  140  150  160  170 %
        34.1
        Masa Grasa Corporal (kg)  40  60  80  100  160  220  280  340  400  460  520 %
        13.6
        Análisis de Obesidad
        IMC (kg/m²)  10.0  15.0  18.5  22.0  25.0  30.0  35.0  40.0  45.0  50.0  55.0
        23.5
        PGC (%)  0.0  5.0  10.0  15.0  20.0  25.0  30.0  35.0  40.0  45.0  50.0
        18.5
        Historial de Composición Corporal
        Peso (kg)  72.0  70.0  70.6  71.3  71.9  68.8  74.9  73.5
        MME (kg)  33.5  32.7  32.7  33.7  33.4  31.5  34.6  34.1
        PGC (%)  18.6  17.8  18.5  17.1  18.3  19.3  19.2  18.5
        """

        let scan = InBodyParser.parse(text: ocrText, profileId: SeedData.profile1Id)
        XCTAssertEqual(scan.dateKey, "2026-12-04")
        XCTAssertEqual(scan.inBodyScore, 78)
        XCTAssertEqual(scan.weightKg, 73.5, accuracy: 0.05)
        XCTAssertEqual(scan.skeletalMuscleMassKg, 34.1, accuracy: 0.05)
        XCTAssertEqual(scan.bodyFatMassKg, 13.6, accuracy: 0.05)
        XCTAssertEqual(scan.bodyFatPercent, 18.5, accuracy: 0.05)
        XCTAssertEqual(scan.bmi ?? 0, 23.5, accuracy: 0.05)
        XCTAssertEqual(scan.bmrKcal, 1663)
        XCTAssertEqual(scan.visceralFatLevel, 5)
        XCTAssertEqual(scan.waistHipRatio ?? 0, 0.90, accuracy: 0.01)
        XCTAssertEqual(scan.obesityDegreePct, 107)
        XCTAssertEqual(scan.totalBodyWaterL ?? 0, 43.8, accuracy: 0.05)
        XCTAssertEqual(scan.proteinKg ?? 0, 12.0, accuracy: 0.05)
        XCTAssertEqual(scan.mineralsKg ?? 0, 4.14, accuracy: 0.02)
        XCTAssertEqual(scan.idealWeightKg ?? 0, 70.5, accuracy: 0.05)
        XCTAssertEqual(scan.weightControlKg ?? 0, -3.0, accuracy: 0.05)
        XCTAssertEqual(scan.fatControlKg ?? 0, -3.0, accuracy: 0.05)
    }

    @MainActor
    func testInBodyCoachCrossAnalysisAndBodyweightSync() {
        let store = AppStore(inMemory: true)

        // Perfil 1 arranca con Octubre, Noviembre y Diciembre 2026 precargados
        XCTAssertEqual(store.profileInBodyScans.count, 3)
        XCTAssertEqual(store.latestInBodyScan?.dateKey, "2026-12-04")
        XCTAssertEqual(store.previousInBodyScan?.dateKey, "2026-11-04")

        // El Coach Bevel debe generar análisis cruzado de músculo + proteína/BMR
        let report = store.bevelReport
        XCTAssertTrue(report.recommendations.contains { $0.id == "inbody-trend-gain" })
        XCTAssertTrue(report.recommendations.contains { $0.id == "inbody-diet-check" })

        // Guardar un nuevo escaneo futuro debe sincronizar el peso corporal del perfil
        let nextScan = InBodyScan(
            id: "inbody-2027-01-04",
            profileId: SeedData.profile1Id,
            measuredAt: Date(),
            dateKey: "2027-01-04",
            inBodyScore: 82,
            weightKg: 71.0,
            skeletalMuscleMassKg: 34.4,
            bodyFatMassKg: 11.2,
            bodyFatPercent: 15.8,
            bmrKcal: 1670,
            visceralFatLevel: 3,
            sourceName: "LookinBody 120 · Ene 2027"
        )
        store.saveInBodyScan(nextScan)
        XCTAssertEqual(store.profileInBodyScans.count, 4)
        XCTAssertEqual(store.latestInBodyScan?.dateKey, "2027-01-04")
        XCTAssertEqual(store.activeProfile.bodyweight ?? 0, nextScan.weightLb, accuracy: 0.2)

        // Nuevo reporte debe detectar recomposición limpia (grasa baja y MME sube!)
        let nextReport = store.bevelReport
        XCTAssertTrue(nextReport.recommendations.contains { $0.id == "inbody-trend-recomp" })
    }

    @MainActor
    func testExactWebSeedRoutinesCardioAndWebBackupImport() throws {
        let store = AppStore(inMemory: true)

        // Verifica que el catálogo completo y las rutinas exactas se cargaron desde seed_routines.json
        XCTAssertEqual(store.db.exercises.count, 90)
        XCTAssertEqual(store.profileRoutines.count, 4) // Beast Slayer (ACSM 2026), The Hybrid, The Hunter, Raider 2025
        XCTAssertEqual(store.activeRoutine?.name, "Beast Slayer")
        XCTAssertEqual(store.activeDay?.name, "Day 1 - Upper 1")
        XCTAssertEqual(store.activeDay?.exercises.first?.customLabel, "Full ROM DB Press")
        XCTAssertEqual(store.activeDay?.exercises.first?.initialWeightLb, 70)
        XCTAssertEqual(store.activeRoutine?.days[1].name, "Day 2 - Lower 1")
        XCTAssertEqual(store.activeRoutine?.days[1].exercises.first?.customLabel, "ATG Leg Press")
        XCTAssertEqual(store.activeRoutine?.days[1].exercises.first?.initialWeightLb, 430)

        // Verifica rutinas de Cardio precargadas y carga desde Apple Watch
        XCTAssertGreaterThanOrEqual(store.profileCardioRoutines.count, 4)
        let customCardio = CardioRoutine(
            id: "cardio-test-1",
            profileId: SeedData.profile1Id,
            name: "Caminata 12% Post-Pesas",
            activity: .zone2Walk,
            targetMinutes: 30,
            targetHrMin: 120,
            targetHrMax: 138,
            intensityNote: "12% · 4.8 km/h",
            notes: nil,
            createdAt: Date()
        )
        store.saveCardioRoutine(customCardio)
        XCTAssertTrue(store.profileCardioRoutines.contains { $0.id == "cardio-test-1" })

        store.loadDemoWatchData()
        let watch = store.profileWatchWorkouts[0]
        store.importWatchWorkoutAsCardio(watch)
        XCTAssertEqual(store.profileCardioSessions.count, 1)
        XCTAssertEqual(store.profileCardioSessions[0].linkedWatchWorkoutId, watch.id)

        // Verifica importación de respaldo JSON desde la PWA web
        let webJson = """
        {
          "version": 1,
          "data": {
            "sessions": [
              {
                "id": "web-sess-001",
                "profileId": "profile-1",
                "routineId": "routine-beast-slayer-profile-1",
                "routineDayId": "day-bs-1",
                "startedAt": "2026-12-15T18:00:00.000Z",
                "completedAt": "2026-12-15T19:15:00.000Z",
                "unit": "lb",
                "sets": [
                  {
                    "id": "ws-1",
                    "routineExerciseId": "re-bs1-full-rom-db",
                    "exerciseId": "ex-full-rom-db-press",
                    "setIndex": 1,
                    "type": "working",
                    "weight": 70,
                    "reps": 8,
                    "rpe": 8.5,
                    "repQuality": "clean",
                    "completedAt": "2026-12-15T18:10:00.000Z"
                  }
                ]
              }
            ]
          }
        }
        """
        let importedCount = try store.mergeWebBackupData(Data(webJson.utf8))
        XCTAssertEqual(importedCount, 1)
        XCTAssertTrue(store.profileSessions.contains { $0.id == "web-sess-001" && $0.routineDayName == "Day 1 - Upper 1" })

        // Verifica Perfil 2 (Isa) con sus 3 rutinas exactas y aislamiento de cardio
        store.switchProfile(to: SeedData.profile2Id)
        XCTAssertEqual(store.profileRoutines.count, 3)
        XCTAssertEqual(store.activeRoutine?.name, "BL + U + L")
        XCTAssertEqual(store.profileCardioSessions.count, 0)
    }

    @MainActor
    func testExerciseSwapFromCatalogAndExtraFoodRebalance() {
        let store = AppStore(inMemory: true)

        // 1. Intercambiar primer ejercicio de Day 1 - Upper 1 por otro del catálogo
        let routine = store.activeRoutine!
        let day = store.activeDay!
        let firstRe = day.exercises[0]
        XCTAssertEqual(firstRe.exerciseId, "ex-full-rom-db-press")
        XCTAssertEqual(firstRe.initialWeightLb, 70)

        let replacement = store.db.exercises.first { $0.id == "ex-flat-press" }!
        store.swapRoutineExercise(
            routineId: routine.id,
            dayId: day.id,
            routineExerciseId: firstRe.id,
            newExercise: replacement
        )
        let updatedRe = store.activeDay!.exercises[0]
        XCTAssertEqual(updatedRe.exerciseId, "ex-flat-press")
        XCTAssertEqual(updatedRe.customLabel, replacement.name)
        XCTAssertNil(updatedRe.initialWeightLb) // Limpia peso obsoleto del ejercicio anterior
        XCTAssertEqual(updatedRe.progression.kind, firstRe.progression.kind) // Conserva progresión

        // Crear ejercicio personalizado y cambiarlo
        let custom = store.addCustomExercise(name: "Press Convergente", muscleGroup: .chest, equipment: .machine)
        XCTAssertTrue(custom.isCustom)
        store.swapRoutineExercise(routineId: routine.id, dayId: day.id, routineExerciseId: firstRe.id, newExercise: custom)
        XCTAssertEqual(store.activeDay!.exercises[0].customLabel, "Press Convergente")

        // 2. Comida extra fuera de dieta y cálculo de ajuste calórico/proteico/carbs/grasas
        let tacos = ExtraFoodEntry(
            id: "extra-tacos",
            name: "Tacos al pastor (3 pzs)",
            calories: 420,
            proteinGrams: 24,
            carbsGrams: 38,
            fatGrams: 18,
            loggedAt: Date()
        )
        store.addExtraFood(tacos)
        let reb = store.todayDietRebalance!
        XCTAssertEqual(reb.status, .adjustMeals)
        XCTAssertEqual(reb.extraKcal, 420)
        XCTAssertEqual(reb.extraProtein, 24)
        XCTAssertEqual(reb.extraFat, 18)
        XCTAssertGreaterThan(reb.fatEqToTrim, 0)
        XCTAssertGreaterThan(reb.carbEqToTrim, 0)
        XCTAssertGreaterThan(reb.proteinEqCredit, 0)
        XCTAssertFalse(reb.mealAdjustments.isEmpty)
        XCTAssertTrue(store.bevelReport.recommendations.contains { $0.id == "extra-food-rebalance" })

        // Exceder presupuesto diario activa sugerencia suave de Zona 2 sin recortar proteína
        let heavyCheat = ExtraFoodEntry(
            id: "extra-heavy",
            name: "Comida abundante",
            calories: 1900,
            proteinGrams: 40,
            carbsGrams: 180,
            fatGrams: 105,
            loggedAt: Date()
        )
        store.addExtraFood(heavyCheat)
        let overReb = store.todayDietRebalance!
        XCTAssertEqual(overReb.status, .overBudget)
        XCTAssertNotNil(overReb.suggestedZone2Minutes)
        XCTAssertNotNil(overReb.softRecoveryTip)
    }

    func testOpenFoodFactsParsingLabelOCRAndMexicanCatalog() throws {
        // 1. Catálogo offline mexicano completo (60+ platillos y todas las categorías)
        XCTAssertGreaterThanOrEqual(DietRebalanceEngine.quickPresets.count, 60)
        let categories = Set(DietRebalanceEngine.quickPresets.map(\.category))
        XCTAssertEqual(categories.count, ExtraFoodCategory.allCases.count)

        // 2. Open Food Facts JSON válido (por porción + por 100g)
        let validJson = """
        {
          "status": 1,
          "product": {
            "code": "7501032398644",
            "product_name_es": "Yoghurt Griego Oikos Natural",
            "brands": "Danone, Oikos",
            "serving_size": "150 g",
            "nutriments": {
              "energy-kcal_serving": 132,
              "proteins_serving": 13.5,
              "carbohydrates_serving": 12.0,
              "fat_serving": 3.2,
              "energy-kcal_100g": 88,
              "proteins_100g": 9.0,
              "carbohydrates_100g": 8.0,
              "fat_100g": 2.1
            }
          }
        }
        """
        let parsed = OpenFoodFactsService.parseSingleProductResponse(data: Data(validJson.utf8))
        XCTAssertNotNil(parsed)
        XCTAssertEqual(parsed?.calories, 132)
        XCTAssertEqual(parsed?.proteinGrams, 14)
        XCTAssertEqual(parsed?.carbsGrams, 12)
        XCTAssertEqual(parsed?.fatGrams, 3)
        XCTAssertEqual(parsed?.caloriesPer100g, 88)

        // status: 0 con HTTP 200 debe devolverse nil
        let notFoundJson = #"{"status": 0, "status_verbose": "product not found"}"#
        XCTAssertNil(OpenFoodFactsService.parseSingleProductResponse(data: Data(notFoundJson.utf8)))

        // 3. OCR de Declaración Nutrimental mexicana (NOM-051)
        let labelText = """
        DECLARACIÓN NUTRIMENTAL
        Tamaño de porción: 1 barra (50 g)
        Contenido energético  880 kJ (210 kcal)
        Proteínas  15.2 g
        Grasas totales  7.4 g
        Grasas saturadas  2.1 g
        Hidratos de carbono disponibles  20.5 g
        Azúcares  3.0 g
        """
        let labelRes = try OpenFoodFactsService.parseNutritionLabelText(labelText)
        XCTAssertEqual(labelRes.calories, 210)
        XCTAssertEqual(labelRes.proteinGrams, 15)
        XCTAssertEqual(labelRes.carbsGrams, 21)
        XCTAssertEqual(labelRes.fatGrams, 7)
    }

    @MainActor
    func testWeeklyVolumeReorderAddRemoveSuggestionsAndSundayVitaminD() {
        let store = AppStore(inMemory: true)
        let routine = store.activeRoutine!
        let day = store.activeDay!
        let originalCount = day.exercises.count
        let firstId = day.exercises[0].id
        let secondId = day.exercises[1].id

        // 1. Reordenar ejercicios del día
        store.moveRoutineExercise(routineId: routine.id, dayId: day.id, routineExerciseId: firstId, direction: 1)
        XCTAssertEqual(store.activeDay?.exercises[0].id, secondId)
        XCTAssertEqual(store.activeDay?.exercises[1].id, firstId)

        // 2. Añadir y quitar ejercicio del día
        let catalogEx = store.db.exercises.first { $0.id == "ex-flat-press" }!
        let added = store.addExerciseToRoutineDay(routineId: routine.id, dayId: day.id, exercise: catalogEx)
        XCTAssertNotNil(added)
        XCTAssertEqual(store.activeDay?.exercises.count, originalCount + 1)
        store.removeRoutineExercise(routineId: routine.id, dayId: day.id, routineExerciseId: added!.id)
        XCTAssertEqual(store.activeDay?.exercises.count, originalCount)

        // 3. Recuento semanal ignora warmup sets y prioriza grupos menos trabajados
        let now = Date()
        let sets: [SetLog] = [
            SetLog(id: "w1", routineExerciseId: firstId, exerciseId: "ex-flat-press", setIndex: 1, type: .warmup, weight: 95, reps: 8, rpe: nil, completedAt: now),
            SetLog(id: "s1", routineExerciseId: firstId, exerciseId: "ex-flat-press", setIndex: 2, type: .working, weight: 185, reps: 8, rpe: 8.5, completedAt: now),
            SetLog(id: "s2", routineExerciseId: firstId, exerciseId: "ex-flat-press", setIndex: 3, type: .working, weight: 185, reps: 8, rpe: 8.5, completedAt: now),
        ]
        store.saveWorkoutSession(day: store.activeDay!, routine: routine, sets: sets, elapsedSeconds: 2400)
        let report = store.weeklyVolumeReport
        XCTAssertEqual(report.totalWorkingSets, 2)
        XCTAssertEqual(report.totalWarmupSets, 1)
        XCTAssertEqual(report.muscleStats.first { $0.muscleGroup == .chest }?.workingSets, 2)
        XCTAssertFalse(report.nextWeekPriorities.isEmpty)

        // 4. Caja de sugerencias y formato de exportación para renovación
        store.addSuggestion(category: .improvement, text: "Agregar temporizador automático")
        XCTAssertEqual(store.pendingSuggestionsCount, 1)
        XCTAssertTrue(store.formattedSuggestionsForRenewal().contains("Agregar temporizador automático"))
        if let firstSug = store.profileSuggestions.first {
            store.toggleSuggestionResolved(firstSug.id)
            XCTAssertEqual(store.pendingSuggestionsCount, 0)
            store.deleteSuggestion(firstSug.id)
            XCTAssertTrue(store.profileSuggestions.isEmpty)
        }

        // 5. Vitamina D: solo se contabiliza los domingos en adherencia (Perfil 1)
        let diet = store.activeDietPlan!
        let monday = Calendar(identifier: .gregorian).date(from: DateComponents(year: 2027, month: 1, day: 4, hour: 12))!
        let sunday = Calendar(identifier: .gregorian).date(from: DateComponents(year: 2027, month: 1, day: 3, hour: 12))!
        XCTAssertFalse(DietPDFParser.isSunday(monday))
        XCTAssertTrue(DietPDFParser.isSunday(sunday))
        let mondayDue = DietPDFParser.dueSupplements(for: diet, on: monday)
        let sundayDue = DietPDFParser.dueSupplements(for: diet, on: sunday)
        XCTAssertFalse(mondayDue.contains { DietPDFParser.isSundayOnlySupplement($0) })
        XCTAssertTrue(sundayDue.contains { DietPDFParser.isSundayOnlySupplement($0) })

        let allDailyDone = DailyHealthRecord(
            id: "h-mon",
            profileId: SeedData.profile1Id,
            dateKey: "2027-01-04",
            completedMealIds: diet.meals.map(\.id),
            completedSupplements: mondayDue,
            waterLiters: diet.waterTargetLiters,
            updatedAt: monday
        )
        XCTAssertEqual(DietPDFParser.computeAdherence(plan: diet, entry: allDailyDone, on: monday).pct, 100)
        XCTAssertLessThan(DietPDFParser.computeAdherence(plan: diet, entry: allDailyDone, on: sunday).pct, 100)
    }

    func testDay3Dec31SessionSeedAndVolume() {
        let session = SeedData.createDay3Dec31Session(profileId: SeedData.profile1Id)
        XCTAssertEqual(session.id, "session-2026-12-31-day3")
        XCTAssertEqual(session.routineDayId, "day-bs-3")
        XCTAssertEqual(session.sets.count, 18)
        let evalDate = Calendar.current.date(from: DateComponents(year: 2027, month: 1, day: 1, hour: 12))!
        let report = WeeklyVolumeEngine.evaluate(sessions: [session], exercises: SeedData.baseExerciseCatalog, now: evalDate)
        XCTAssertEqual(report.totalWorkingSets, 18)
        XCTAssertEqual(report.muscleStats.first { $0.muscleGroup == .back }?.workingSets, 6)
        XCTAssertEqual(report.muscleStats.first { $0.muscleGroup == .biceps }?.workingSets, 6)
        XCTAssertEqual(report.muscleStats.first { $0.muscleGroup == .rearDelts }?.workingSets, 3)
        XCTAssertEqual(report.muscleStats.first { $0.muscleGroup == .abs }?.workingSets, 3)
    }
}
