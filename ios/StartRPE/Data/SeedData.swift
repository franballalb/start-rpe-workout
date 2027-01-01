import Foundation

private final class SeedBundleToken {}

private struct SeedRoutineDTO: Codable {
    let id: String
    let profileId: String
    let name: String
    let description: String?
    let scheduleNote: String?
    let active: Bool
    let days: [RoutineDay]
}

private struct SeedBundlePayload: Codable {
    let exercises: [Exercise]
    let routines: [SeedRoutineDTO]
}

enum SeedData {
    static let profile1Id = "profile-1"
    static let profile2Id = "profile-2"

    private static let cachedBundle: SeedBundlePayload? = loadBundledSeed()

    private static func loadBundledSeed() -> SeedBundlePayload? {
        let bundles = [Bundle.main, Bundle(for: SeedBundleToken.self)]
        for bundle in bundles {
            if let url = bundle.url(forResource: "seed_routines", withExtension: "json"),
               let data = try? Data(contentsOf: url),
               let decoded = try? JSONDecoder().decode(SeedBundlePayload.self, from: data) {
                return decoded
            }
        }
        return nil
    }

    static var baseExerciseCatalog: [Exercise] {
        cachedBundle?.exercises ?? fallbackExercises
    }

    static func createInitialRoutines(now: Date = Date()) -> [Routine] {
        if let bundled = cachedBundle {
            return bundled.routines.map { dto in
                Routine(
                    id: dto.id,
                    profileId: dto.profileId,
                    name: dto.name,
                    description: dto.description,
                    scheduleNote: dto.scheduleNote,
                    active: dto.active,
                    days: dto.days,
                    createdAt: now,
                    updatedAt: now
                )
            }
        }
        return []
    }

    static func createInitialDatabase(now: Date = Date()) -> AppDatabase {
        let p1 = UserProfile(
            id: profile1Id,
            name: "Perfil 1",
            accentHex: "#28CD4F",
            weightUnit: .lb,
            rpeTolerance: 0.5,
            bodyweight: 162.0,
            createdAt: now
        )
        let p2 = UserProfile(
            id: profile2Id,
            name: "Perfil 2 (Isa)",
            accentHex: "#7160D1",
            weightUnit: .kg,
            rpeTolerance: 0.5,
            bodyweight: nil,
            createdAt: now.addingTimeInterval(1)
        )

        return AppDatabase(
            schemaVersion: 6,
            activeProfileId: profile1Id,
            profiles: [p1, p2],
            exercises: baseExerciseCatalog,
            routines: createInitialRoutines(now: now),
            sessions: [],
            watchWorkouts: [],
            dailyHealth: [],
            dietPlans: [createDietaDiciembre(profileId: profile1Id, now: now)],
            inBodyScans: createInitialInBodyScans(profileId: profile1Id),
            cardioRoutines: createInitialCardioRoutines(profileId: profile1Id, now: now)
                + createInitialCardioRoutines(profileId: profile2Id, now: now),
            cardioSessions: []
        )
    }

    /// Sesión registrada el 31 Dic 2026 (Day 3 - Pull & Bíceps) mientras la app esperaba renovación de Xcode.
    static func createDay3Dec31Session(profileId: String = profile1Id) -> WorkoutSession {
        let cal = Calendar.current
        let startedAt = cal.date(from: DateComponents(year: 2026, month: 12, day: 31, hour: 12, minute: 0))
            ?? Date(timeIntervalSince1970: 1_798_740_000)
        let completedAt = startedAt.addingTimeInterval(3900)

        func workingSet(_ id: String, re: String, ex: String, idx: Int, w: Double, reps: Int, rpe: Double) -> SetLog {
            SetLog(
                id: id,
                routineExerciseId: re,
                exerciseId: ex,
                setIndex: idx,
                type: .working,
                weight: w,
                reps: reps,
                rpe: rpe,
                repQuality: .clean,
                completedAt: completedAt
            )
        }

        return WorkoutSession(
            id: "session-2026-12-31-day3",
            profileId: profileId,
            routineId: "routine-beast-slayer-\(profileId)",
            routineDayId: "day-bs-3",
            routineDayName: "Day 3 - Pull & Bíceps",
            startedAt: startedAt,
            completedAt: completedAt,
            unit: .lb,
            isDeload: false,
            elapsedSeconds: nil,
            notes: "Registrado el 31 Dic 2026",
            sets: [
                workingSet("d3-1-1", re: "re-bs3-one-arm-row", ex: "ex-one-arm-db-row", idx: 1, w: 55, reps: 8, rpe: 8.5),
                workingSet("d3-1-2", re: "re-bs3-one-arm-row", ex: "ex-one-arm-db-row", idx: 2, w: 55, reps: 10, rpe: 8.5),
                workingSet("d3-1-3", re: "re-bs3-one-arm-row", ex: "ex-one-arm-db-row", idx: 3, w: 55, reps: 10, rpe: 8.5),
                workingSet("d3-2-1", re: "re-bs3-diag-pulldown", ex: "ex-diagonal-pulldown", idx: 1, w: 135, reps: 8, rpe: 8.5),
                workingSet("d3-2-2", re: "re-bs3-diag-pulldown", ex: "ex-diagonal-pulldown", idx: 2, w: 135, reps: 10, rpe: 8.5),
                workingSet("d3-2-3", re: "re-bs3-diag-pulldown", ex: "ex-diagonal-pulldown", idx: 3, w: 135, reps: 10, rpe: 8.5),
                workingSet("d3-3-1", re: "re-bs3-rev-pec-deck", ex: "ex-reverse-pec-deck", idx: 1, w: 100, reps: 8, rpe: 8.5),
                workingSet("d3-3-2", re: "re-bs3-rev-pec-deck", ex: "ex-reverse-pec-deck", idx: 2, w: 100, reps: 8, rpe: 8.5),
                workingSet("d3-3-3", re: "re-bs3-rev-pec-deck", ex: "ex-reverse-pec-deck", idx: 3, w: 100, reps: 8, rpe: 8.5),
                workingSet("d3-4-1", re: "re-bs3-preacher-curl", ex: "ex-preacher-curl", idx: 1, w: 70, reps: 7, rpe: 9.5),
                workingSet("d3-4-2", re: "re-bs3-preacher-curl", ex: "ex-preacher-curl", idx: 2, w: 70, reps: 8, rpe: 9.5),
                workingSet("d3-4-3", re: "re-bs3-preacher-curl", ex: "ex-preacher-curl", idx: 3, w: 60, reps: 10, rpe: 8.5),
                workingSet("d3-5a-1", re: "re-bs3-hammer-curl", ex: "ex-hammer-curl", idx: 1, w: 35, reps: 10, rpe: 8.5),
                workingSet("d3-5a-2", re: "re-bs3-hammer-curl", ex: "ex-hammer-curl", idx: 2, w: 40, reps: 7, rpe: 9.0),
                workingSet("d3-5a-3", re: "re-bs3-hammer-curl", ex: "ex-hammer-curl", idx: 3, w: 40, reps: 8, rpe: 9.0),
                workingSet("d3-5b-1", re: "re-bs3-leg-raises", ex: "ex-leg-raises", idx: 1, w: 0, reps: 12, rpe: 8.5),
                workingSet("d3-5b-2", re: "re-bs3-leg-raises", ex: "ex-leg-raises", idx: 2, w: 0, reps: 12, rpe: 8.5),
                workingSet("d3-5b-3", re: "re-bs3-leg-raises", ex: "ex-leg-raises", idx: 3, w: 0, reps: 12, rpe: 8.5),
            ]
        )
    }

    static func createInitialCardioRoutines(profileId: String, now: Date = Date()) -> [CardioRoutine] {
        [
            CardioRoutine(
                id: "cardio-z2-walk-\(profileId)",
                profileId: profileId,
                name: "Caminata Inclinada Zona 2",
                activity: .zone2Walk,
                targetMinutes: 35,
                targetHrMin: 115,
                targetHrMax: 140,
                intensityNote: "Inclinación 10–12% · 4.6–5.0 km/h",
                notes: "Ideal post-fuerza o en día de descanso: oxida grasa sin interferir con la recuperación muscular.",
                createdAt: now
            ),
            CardioRoutine(
                id: "cardio-stairs-\(profileId)",
                profileId: profileId,
                name: "Escaladora Zona 2",
                activity: .stairs,
                targetMinutes: 30,
                targetHrMin: 120,
                targetHrMax: 142,
                intensityNote: "Nivel 6–8 constante · Sin recargar brazos",
                notes: "Mantén ritmo respiratorio nasal controlado durante todo el bloque.",
                createdAt: now
            ),
            CardioRoutine(
                id: "cardio-cycling-\(profileId)",
                profileId: profileId,
                name: "Bici Estática Aeróbica",
                activity: .cycling,
                targetMinutes: 40,
                targetHrMin: 118,
                targetHrMax: 138,
                intensityNote: "Cadencia 80–90 rpm · Resistencia media",
                notes: "Bajo impacto articular, perfecta después de día de pierna.",
                createdAt: now
            ),
            CardioRoutine(
                id: "cardio-hiit-\(profileId)",
                profileId: profileId,
                name: "HIIT Intervalos 20 min",
                activity: .hiit,
                targetMinutes: 20,
                targetHrMin: 150,
                targetHrMax: 175,
                intensityNote: "12 rondas: 30s fuerte / 60s suave + 2m enfriamiento",
                notes: "Úsalo cuando tu Recuperación en Bevel esté en verde (≥75%).",
                createdAt: now
            ),
        ]
    }

    static func createDietaDiciembre(profileId: String, now: Date = Date()) -> DietPlan {
        DietPlan(
            id: "diet-diciembre-\(profileId)",
            profileId: profileId,
            name: "Dieta Diciembre (Control de grasa)",
            fileName: "Dieta_Diciembre.pdf",
            nutritionist: "Ln. Mariel Espinosa Solis",
            planDate: "04 DICIEMBRE 26",
            durationWeeks: 4,
            goalType: .fatLoss,
            goalLabel: "Control de grasa",
            targetCalories: 2150,
            proteinGrams: 196,
            carbsGrams: 178,
            fatGrams: 75,
            macrosEstimatedFromEquivalents: true,
            waterTargetLiters: 2.5,
            meals: [
                DietMeal(
                    id: "meal-1",
                    order: 1,
                    name: "Desayuno",
                    timeWindow: "6:00 – 10:00",
                    equivalents: DietEquivalents(vegetables: 2, fruits: 1, cereals: 2, protein: 4, fats: 2),
                    items: [
                        "Omelette / revuelto: 1 tz claras + 1 huevo entero con 2 tz vegetales + 1 cdita aceite + 1 lunita aguacate",
                        "Cereal: 2 tortillas de maíz, 2 rebanadas pan integral o ½ tz avena cocida",
                        "Fruta: 1 tz papaya/melón, 1 manzana o 1 taza frutos rojos",
                    ]
                ),
                DietMeal(
                    id: "meal-2",
                    order: 2,
                    name: "Colación 1",
                    timeWindow: "11:00 – 13:00",
                    equivalents: DietEquivalents(vegetables: nil, fruits: 1, cereals: 1, protein: 3, fats: 1),
                    items: [
                        "1 scoop de proteína SF + creatina + 1 fruta",
                        "Cereal: 1 tostada horneada o ½ tz arroz inflado + 10 almendras o 1 cdita crema de cacahuate",
                    ]
                ),
                DietMeal(
                    id: "meal-3",
                    order: 3,
                    name: "Comida",
                    timeWindow: "2:00 – 4:00",
                    equivalents: DietEquivalents(vegetables: 2, fruits: nil, cereals: 3, protein: 5, fats: 4),
                    items: [
                        "Proteína: 200 g pechuga de pollo, pescado blanco, salmón o carne magra en peso crudo",
                        "Cereales: ¾ tz arroz/quinoa cocida, 210 g camote/papa o 3 tortillas de maíz",
                        "Vegetales: 2 tz ensalada fresca o vegetales al vapor",
                        "Grasas: 2 cditas aceite + 2 lunitas aguacate · Agua sin azúcar",
                    ]
                ),
                DietMeal(
                    id: "meal-4",
                    order: 4,
                    name: "Colación 2",
                    timeWindow: "5:00 – 7:00",
                    equivalents: DietEquivalents(vegetables: nil, fruits: 1, cereals: nil, protein: 3, fats: 1),
                    items: [
                        "1 tz de frutos rojos + 10 almendras o 7 nueces",
                        "1.5 tz yoghurt natural griego o 1 lata de atún en agua con pepino",
                    ]
                ),
                DietMeal(
                    id: "meal-5",
                    order: 5,
                    name: "Cena + Caseína",
                    timeWindow: "Máx 10:00pm",
                    equivalents: DietEquivalents(vegetables: 2, fruits: nil, cereals: 3, protein: 5, fats: 3),
                    items: [
                        "Proteína: 150 g pollo deshebrado, 1 lata atún + 1 sobre, o 200 g pescado/pechuga",
                        "Cereales: ¾ tz arroz/quinoa cocida o 210 g papa/camote cocido",
                        "Vegetales: 2 tz al vapor, ensalada verde o a la mexicana",
                        "Grasas: 3 cditas aceite o 2 lunitas aguacate + 1 cdita aceite",
                        "+ 1 scoop de caseína antes de dormir",
                    ]
                ),
            ],
            supplements: [
                "Creatina 7.5 g",
                "Proteína SF",
                "Vitamina D 5,000 UI",
                "Lysi 2 cápsulas por la noche",
                "Berberina 2 cápsulas en desayuno",
            ],
            freeFoods: [
                "Libres para cocinar: limón, mostaza, vinagres, chiles, vegetales, sal y pimienta",
                "Snacks libres: jícama, pepino, gelatina light, 1 bolita de helado Holanda sin azúcar ocasional",
            ],
            guidelines: [
                "Agua: 2 a 3 litros de agua natural al día",
                "1 día libre a la semana, libre de alcohol",
                "Evitar fritos, empanizados o salsas cremosas",
            ],
            labStudiesNote: "ENERO 4: Glucosa, Insulina, 25 Hidroxi Vitamina D",
            anthropometry: AnthropometrySnapshot(
                date: "04 DICIEMBRE 26",
                waistCm: 96.5,
                quadCm: 80,
                hipCm: nil,
                weightKg: nil,
                skinfoldsMm: [
                    "Escapular": 17,
                    "Tricipital": 8,
                    "Bicipital": 3,
                    "Cresta iliaca": 30,
                    "Supraespinal": 20,
                    "Abdominal": 30,
                ]
            ),
            active: true,
            createdAt: now,
            updatedAt: now
        )
    }

    static func createInitialInBodyScans(profileId: String) -> [InBodyScan] {
        func makeDate(year: Int, month: Int, day: Int, hour: Int, minute: Int) -> Date {
            var comps = DateComponents()
            comps.year = year
            comps.month = month
            comps.day = day
            comps.hour = hour
            comps.minute = minute
            return Calendar.current.date(from: comps) ?? Date()
        }

        let octDate = makeDate(year: 2026, month: 10, day: 7, hour: 13, minute: 1)
        let novDate = makeDate(year: 2026, month: 11, day: 4, hour: 12, minute: 47)

        let octScan = InBodyScan(
            id: "inbody-2026-10-07",
            profileId: profileId,
            measuredAt: octDate,
            dateKey: "2026-10-07",
            inBodyScore: 78,
            weightKg: 74.9,
            skeletalMuscleMassKg: 34.6,
            bodyFatMassKg: 14.4,
            bodyFatPercent: 19.2,
            bmi: 23.9,
            bmrKcal: 1676,
            visceralFatLevel: 5,
            waistHipRatio: 0.91,
            obesityDegreePct: 109,
            totalBodyWaterL: 44.2,
            proteinKg: 12.1,
            mineralsKg: 4.18,
            idealWeightKg: 71.2,
            weightControlKg: -3.7,
            fatControlKg: -3.7,
            muscleControlKg: 0.0,
            segmentalLean: InBodySegmental(
                leftArmKg: 3.30,
                rightArmKg: 3.41,
                trunkKg: 27.1,
                leftLegKg: 9.21,
                rightLegKg: 9.31,
                leftArmPct: 104.3,
                rightArmPct: 107.9,
                trunkPct: 102.4,
                leftLegPct: 94.8,
                rightLegPct: 95.9
            ),
            segmentalFat: InBodySegmental(
                leftArmKg: 0.7,
                rightArmKg: 0.7,
                trunkKg: 7.7,
                leftLegKg: 2.0,
                rightLegKg: 2.1,
                leftArmPct: 120.2,
                rightArmPct: 110.6,
                trunkPct: 176.8,
                leftLegPct: 114.8,
                rightLegPct: 115.9
            ),
            sourceName: "LookinBody 120 · Oct 2026",
            notes: "Línea base inicial · 177 cm, 26 años."
        )

        let novScan = InBodyScan(
            id: "inbody-2026-11-04",
            profileId: profileId,
            measuredAt: novDate,
            dateKey: "2026-11-04",
            inBodyScore: 80,
            weightKg: 69.1,
            skeletalMuscleMassKg: 33.6,
            bodyFatMassKg: 10.2,
            bodyFatPercent: 14.7,
            bmi: 22.1,
            bmrKcal: 1643,
            visceralFatLevel: 3,
            waistHipRatio: 0.88,
            obesityDegreePct: 100,
            totalBodyWaterL: 43.1,
            proteinKg: 11.8,
            mineralsKg: 3.99,
            idealWeightKg: 69.1,
            weightControlKg: 0.0,
            fatControlKg: 0.0,
            muscleControlKg: 0.0,
            segmentalLean: InBodySegmental(
                leftArmKg: 3.30,
                rightArmKg: 3.30,
                trunkKg: 26.5,
                leftLegKg: 9.11,
                rightLegKg: 9.11,
                leftArmPct: 105.4,
                rightArmPct: 107.7,
                trunkPct: 102.4,
                leftLegPct: 95.7,
                rightLegPct: 96.3
            ),
            segmentalFat: InBodySegmental(
                leftArmKg: 0.4,
                rightArmKg: 0.4,
                trunkKg: 5.1,
                leftLegKg: 1.6,
                rightLegKg: 1.6,
                leftArmPct: 71.4,
                rightArmPct: 65.4,
                trunkPct: 116.6,
                leftLegPct: 87.7,
                rightLegPct: 88.3
            ),
            sourceName: "LookinBody 120 · Nov 2026",
            notes: "−4.2 kg grasa (−4.5% PGC), visceral 5→3 y simetría izquierda/derecha perfecta."
        )

        let decScan = createDecember2026InBodyScan(profileId: profileId)
        return [decScan, novScan, octScan]
    }

    static func createDecember2026InBodyScan(profileId: String) -> InBodyScan {
        var comps = DateComponents()
        comps.year = 2026
        comps.month = 12
        comps.day = 4
        comps.hour = 13
        comps.minute = 22
        let decDate = Calendar.current.date(from: comps) ?? Date()

        return InBodyScan(
            id: "inbody-2026-12-04",
            profileId: profileId,
            measuredAt: decDate,
            dateKey: "2026-12-04",
            inBodyScore: 78,
            weightKg: 73.5,
            skeletalMuscleMassKg: 34.1,
            bodyFatMassKg: 13.6,
            bodyFatPercent: 18.5,
            bmi: 23.5,
            bmrKcal: 1663,
            visceralFatLevel: 5,
            waistHipRatio: 0.90,
            obesityDegreePct: 107,
            totalBodyWaterL: 43.8,
            proteinKg: 12.0,
            mineralsKg: 4.14,
            idealWeightKg: 70.5,
            weightControlKg: -3.0,
            fatControlKg: -3.0,
            muscleControlKg: 0.0,
            segmentalLean: InBodySegmental(
                leftArmKg: 3.30,
                rightArmKg: 3.41,
                trunkKg: 26.7,
                leftLegKg: 9.11,
                rightLegKg: 9.21,
                leftArmPct: 103.2,
                rightArmPct: 106.9,
                trunkPct: 101.4,
                leftLegPct: 94.9,
                rightLegPct: 95.2
            ),
            segmentalFat: InBodySegmental(
                leftArmKg: 0.7,
                rightArmKg: 0.6,
                trunkKg: 7.2,
                leftLegKg: 2.0,
                rightLegKg: 2.0,
                leftArmPct: 111.8,
                rightArmPct: 101.6,
                trunkPct: 165.0,
                leftLegPct: 110.7,
                rightLegPct: 111.4
            ),
            sourceName: "LookinBody 120 · Dic 2026",
            notes: "ID 050819-1 · −1.4 kg peso y −0.8 kg grasa vs Oct en la misma báscula."
        )
    }

    private static let fallbackExercises: [Exercise] = [
        Exercise(id: "ex-flat-press", name: "Press plano (barra o mancuerna)", muscleGroup: .chest, equipment: .barbell, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "ex-atg-leg-press", name: "ATG Leg Press", muscleGroup: .quads, equipment: .machine, defaultIncrementKg: 5, defaultIncrementLb: 10),
        Exercise(id: "ex-neutral-pullup", name: "Neutral Pull-Up", muscleGroup: .back, equipment: .bodyweight, defaultIncrementKg: 2.5, defaultIncrementLb: 5, isWeightedCalisthenics: true),
    ]
}
