import Foundation

enum SeedData {
    static let profile1Id = "profile-1"
    static let profile2Id = "profile-2"

    static func createInitialDatabase(now: Date = Date()) -> AppDatabase {
        let p1 = UserProfile(
            id: profile1Id,
            name: "Perfil 1",
            accentHex: "#28CD4F",
            weightUnit: .lb,
            rpeTolerance: 0.5,
            bodyweight: 152.3,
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
            schemaVersion: 2,
            activeProfileId: profile1Id,
            profiles: [p1, p2],
            exercises: baseExerciseCatalog,
            routines: createInitialRoutines(now: now),
            sessions: [],
            watchWorkouts: [],
            dailyHealth: [],
            dietPlans: [createDietaDiciembre(profileId: profile1Id, now: now)],
            inBodyScans: createInitialInBodyScans(profileId: profile1Id)
        )
    }

    static let baseExerciseCatalog: [Exercise] = [
        // Pecho
        Exercise(id: "bench_press", name: "Barbell Bench Press", muscleGroup: .chest, equipment: .barbell, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "incline_db_press", name: "Incline Dumbbell Press", muscleGroup: .chest, equipment: .dumbbell, defaultIncrementKg: 2, defaultIncrementLb: 5),
        Exercise(id: "weighted_dips", name: "Weighted Chest Dips", muscleGroup: .chest, equipment: .bodyweight, defaultIncrementKg: 2.5, defaultIncrementLb: 5, isWeightedCalisthenics: true),
        Exercise(id: "cable_fly", name: "Cable Chest Fly / Pec Deck", muscleGroup: .chest, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "machine_chest_press", name: "Incline Machine Chest Press", muscleGroup: .chest, equipment: .machine, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "pushup", name: "Push-Up (Weighted / Deficit)", muscleGroup: .chest, equipment: .bodyweight, defaultIncrementKg: 2.5, defaultIncrementLb: 5, isWeightedCalisthenics: true),

        // Espalda
        Exercise(id: "weighted_pullup", name: "Weighted Pull-Up / Chin-Up", muscleGroup: .back, equipment: .bodyweight, defaultIncrementKg: 2.5, defaultIncrementLb: 5, isWeightedCalisthenics: true),
        Exercise(id: "lat_pulldown", name: "Lat Pulldown (Wide / Neutral)", muscleGroup: .back, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "barbell_row", name: "Barbell / Pendlay Row", muscleGroup: .back, equipment: .barbell, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "chest_supported_row", name: "Chest-Supported T-Bar / Machine Row", muscleGroup: .back, equipment: .machine, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "cable_row", name: "Seated Cable Row", muscleGroup: .back, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "single_arm_db_row", name: "Single-Arm Dumbbell Row", muscleGroup: .back, equipment: .dumbbell, defaultIncrementKg: 2, defaultIncrementLb: 5),
        Exercise(id: "straight_arm_pulldown", name: "Straight-Arm Cable Pulldown", muscleGroup: .back, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),

        // Hombros + Deltoide posterior
        Exercise(id: "ohp", name: "Overhead Barbell Press", muscleGroup: .shoulders, equipment: .barbell, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "seated_db_ohp", name: "Seated Dumbbell Shoulder Press", muscleGroup: .shoulders, equipment: .dumbbell, defaultIncrementKg: 2, defaultIncrementLb: 5),
        Exercise(id: "lateral_raise", name: "Dumbbell / Cable Lateral Raise", muscleGroup: .shoulders, equipment: .dumbbell, defaultIncrementKg: 1, defaultIncrementLb: 2.5),
        Exercise(id: "cable_lateral_raise", name: "Single-Arm Cable Lateral Raise", muscleGroup: .shoulders, equipment: .cable, defaultIncrementKg: 1, defaultIncrementLb: 2.5),
        Exercise(id: "face_pull", name: "Cable Face Pull", muscleGroup: .rearDelts, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "reverse_pec_deck", name: "Reverse Pec Deck / Rear Delt Fly", muscleGroup: .rearDelts, equipment: .machine, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "rear_delt_db_fly", name: "Bent-Over Dumbbell Rear Delt Fly", muscleGroup: .rearDelts, equipment: .dumbbell, defaultIncrementKg: 1, defaultIncrementLb: 2.5),

        // Brazos
        Exercise(id: "ez_bar_curl", name: "EZ-Bar / Barbell Curl", muscleGroup: .biceps, equipment: .ezBar, defaultIncrementKg: 1.25, defaultIncrementLb: 2.5),
        Exercise(id: "incline_db_curl", name: "Incline Dumbbell Curl", muscleGroup: .biceps, equipment: .dumbbell, defaultIncrementKg: 1, defaultIncrementLb: 2.5),
        Exercise(id: "hammer_curl", name: "Dumbbell Hammer Curl", muscleGroup: .biceps, equipment: .dumbbell, defaultIncrementKg: 1, defaultIncrementLb: 2.5),
        Exercise(id: "cable_curl", name: "Cable Bayesian Curl", muscleGroup: .biceps, equipment: .cable, defaultIncrementKg: 1.25, defaultIncrementLb: 2.5),
        Exercise(id: "triceps_pushdown", name: "Cable Triceps Pushdown", muscleGroup: .triceps, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "overhead_triceps_ext", name: "Overhead Cable / EZ Triceps Extension", muscleGroup: .triceps, equipment: .cable, defaultIncrementKg: 1.25, defaultIncrementLb: 2.5),
        Exercise(id: "skullcrusher", name: "EZ-Bar Skullcrusher", muscleGroup: .triceps, equipment: .ezBar, defaultIncrementKg: 1.25, defaultIncrementLb: 2.5),
        Exercise(id: "wrist_curl", name: "Wrist Curl / Reverse Curl", muscleGroup: .forearms, equipment: .dumbbell, defaultIncrementKg: 1, defaultIncrementLb: 2.5),

        // Pierna: Quads, Femoral, Glúteo, Aductores/Abductores, Gemelos
        Exercise(id: "back_squat", name: "Barbell Back Squat", muscleGroup: .quads, equipment: .barbell, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "hack_squat", name: "Hack Squat / Pendulum Squat", muscleGroup: .quads, equipment: .machine, defaultIncrementKg: 5, defaultIncrementLb: 10),
        Exercise(id: "leg_press", name: "45° Leg Press", muscleGroup: .quads, equipment: .machine, defaultIncrementKg: 5, defaultIncrementLb: 10),
        Exercise(id: "bulgarian_split_squat", name: "Bulgarian Split Squat", muscleGroup: .quads, equipment: .dumbbell, defaultIncrementKg: 2, defaultIncrementLb: 5),
        Exercise(id: "leg_extension", name: "Leg Extension", muscleGroup: .quads, equipment: .machine, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "rdl_barbell", name: "Romanian Deadlift (RDL)", muscleGroup: .hamstrings, equipment: .barbell, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "rdl_cable", name: "Cable / Dumbbell RDL", muscleGroup: .hamstrings, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "lying_leg_curl", name: "Lying / Seated Leg Curl", muscleGroup: .hamstrings, equipment: .machine, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "hip_thrust", name: "Barbell / Machine Hip Thrust", muscleGroup: .glutes, equipment: .barbell, defaultIncrementKg: 5, defaultIncrementLb: 10),
        Exercise(id: "cable_glute_kickback", name: "Cable Glute Kickback", muscleGroup: .glutes, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "step_up", name: "Glute-Biased Step-Up", muscleGroup: .glutes, equipment: .dumbbell, defaultIncrementKg: 2, defaultIncrementLb: 5),
        Exercise(id: "hip_adduction", name: "Hip Adduction Machine", muscleGroup: .adductors, equipment: .machine, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "hip_abduction", name: "Hip Abduction Machine", muscleGroup: .abductors, equipment: .machine, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "standing_calf_raise", name: "Standing Calf Raise", muscleGroup: .calves, equipment: .machine, defaultIncrementKg: 2.5, defaultIncrementLb: 5),

        // Core, Espalda baja, Cuello
        Exercise(id: "hanging_leg_raise", name: "Hanging Leg Raise", muscleGroup: .abs, equipment: .bodyweight, defaultIncrementKg: 1, defaultIncrementLb: 2.5),
        Exercise(id: "cable_crunch", name: "Cable Rope Crunch", muscleGroup: .abs, equipment: .cable, defaultIncrementKg: 2.5, defaultIncrementLb: 5),
        Exercise(id: "back_extension", name: "45° Back Extension", muscleGroup: .lowerBack, equipment: .bodyweight, defaultIncrementKg: 2.5, defaultIncrementLb: 5, isWeightedCalisthenics: true),
        Exercise(id: "neck_curl", name: "Neck Flexion / Extension (ALL CLEAN REPS)", muscleGroup: .neck, equipment: .plate, defaultIncrementKg: 1.25, defaultIncrementLb: 2.5),
    ]

    static func createInitialRoutines(now: Date = Date()) -> [Routine] {
        [
            createBeastSlayer(profileId: profile1Id, active: true, now: now),
            createHybrid(profileId: profile1Id, active: false, now: now),
            createRaider(profileId: profile1Id, active: false, now: now),
            createIsaBLUL(profileId: profile2Id, active: true, now: now),
            createIsaBLULASH(profileId: profile2Id, active: false, now: now),
            createIsaFullBody(profileId: profile2Id, active: false, now: now),
        ]
    }

    private static func re(
        _ id: String,
        _ exId: String,
        _ order: Int,
        _ kind: ProgressionKind,
        _ minS: Int,
        _ maxS: Int,
        _ minR: Int,
        _ maxR: Int,
        _ rpe: Double,
        rest: Int = 120,
        lb: Double? = nil,
        kg: Double? = nil,
        superset: String? = nil,
        notes: String? = nil
    ) -> RoutineExercise {
        RoutineExercise(
            id: id,
            exerciseId: exId,
            customLabel: nil,
            order: order,
            progression: ProgressionConfig(
                kind: kind,
                minSets: minS,
                maxSets: maxS,
                minReps: minR,
                maxReps: maxR,
                targetRpe: rpe,
                requireCleanReps: true,
                perSetProgression: kind == .dynamicDouble
            ),
            weightIncrement: nil,
            initialWeightKg: kg,
            initialWeightLb: lb,
            restSeconds: rest,
            supersetGroup: superset,
            notes: notes
        )
    }

    static func createBeastSlayer(profileId: String, active: Bool, now: Date) -> Routine {
        Routine(
            id: "routine-beast-slayer",
            profileId: profileId,
            name: "Beast Slayer",
            description: "Split 5 días con Dynamic Double Progression por serie, calidad limpia y sesiones de 60–90 min.",
            scheduleNote: "5 días/semana · Cronómetro 60–90 min tras calentamiento",
            active: active,
            days: [
                RoutineDay(id: "bs-d1", name: "Día 1 - Lower (Quads & Glúteo)", order: 1, targetMinMinutes: 60, targetMaxMinutes: 90, restDaysAfter: 0, cardioNote: nil, exercises: [
                    re("bs-1-1", "back_squat", 1, .dynamicDouble, 3, 4, 5, 8, 8.5, rest: 180, lb: 225),
                    re("bs-1-2", "rdl_barbell", 2, .dynamicDouble, 3, 3, 6, 10, 8.5, rest: 150, lb: 185),
                    re("bs-1-3", "leg_extension", 3, .timedReps, 1, 1, 30, 40, 9.0, rest: 90, lb: 110, notes: "30–40 reps totales lo más rápido posible."),
                    re("bs-1-4", "lying_leg_curl", 4, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 90, lb: 95),
                    re("bs-1-5", "standing_calf_raise", 5, .doubleProgression, 3, 4, 10, 15, 9.0, rest: 60, lb: 150),
                ]),
                RoutineDay(id: "bs-d2", name: "Día 2 - Upper (Fuerza)", order: 2, targetMinMinutes: 60, targetMaxMinutes: 90, restDaysAfter: 0, cardioNote: nil, exercises: [
                    re("bs-2-1", "bench_press", 1, .dynamicDouble, 3, 4, 5, 8, 8.5, rest: 180, lb: 185),
                    re("bs-2-2", "weighted_pullup", 2, .tripleProgression, 3, 4, 6, 10, 8.5, rest: 150, lb: 25, notes: "Suma peso corporal + lastre (Q4)."),
                    re("bs-2-3", "incline_db_press", 3, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120, lb: 70),
                    re("bs-2-4", "chest_supported_row", 4, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120, lb: 135),
                    re("bs-2-5", "lateral_raise", 5, .timedReps, 1, 1, 30, 50, 9.0, rest: 60, lb: 20),
                ]),
                RoutineDay(id: "bs-d3", name: "Día 3 - Pecasaurus & Sharms", order: 3, targetMinMinutes: 60, targetMaxMinutes: 90, restDaysAfter: 1, cardioNote: nil, exercises: [
                    re("bs-3-1", "weighted_dips", 1, .dynamicDouble, 3, 4, 6, 10, 8.5, rest: 120, lb: 25),
                    re("bs-3-2", "ohp", 2, .dynamicDouble, 3, 3, 6, 10, 8.5, rest: 150, lb: 115),
                    re("bs-3-3", "ez_bar_curl", 3, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 75, lb: 75, superset: "A"),
                    re("bs-3-4", "overhead_triceps_ext", 4, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 75, lb: 55, superset: "A"),
                    re("bs-3-5", "reverse_pec_deck", 5, .doubleProgression, 3, 4, 12, 15, 8.5, rest: 60, lb: 90),
                ]),
                RoutineDay(id: "bs-d4", name: "Día 4 - Lower Posterior & Espalda", order: 4, targetMinMinutes: 60, targetMaxMinutes: 90, restDaysAfter: 0, cardioNote: nil, exercises: [
                    re("bs-4-1", "hack_squat", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 150, lb: 230),
                    re("bs-4-2", "barbell_row", 2, .dynamicDouble, 3, 4, 6, 10, 8.5, rest: 150, lb: 175),
                    re("bs-4-3", "hip_thrust", 3, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120, lb: 225),
                    re("bs-4-4", "lat_pulldown", 4, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 90, lb: 140),
                    re("bs-4-5", "hanging_leg_raise", 5, .amrapSets, 3, 3, 10, 20, 8.5, rest: 60),
                ]),
                RoutineDay(id: "bs-d5", name: "Día 5 - Brazos, Hombros & Cuello", order: 5, targetMinMinutes: 55, targetMaxMinutes: 80, restDaysAfter: 1, cardioNote: nil, exercises: [
                    re("bs-5-1", "incline_db_curl", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 75, lb: 30, superset: "A"),
                    re("bs-5-2", "triceps_pushdown", 2, .dynamicDouble, 3, 4, 10, 15, 8.5, rest: 75, lb: 70, superset: "A"),
                    re("bs-5-3", "cable_lateral_raise", 3, .dynamicDouble, 3, 4, 12, 15, 8.5, rest: 60, lb: 15),
                    re("bs-5-4", "face_pull", 4, .doubleProgression, 3, 4, 12, 18, 8.5, rest: 60, lb: 55),
                    re("bs-5-5", "neck_curl", 5, .doubleProgression, 3, 3, 15, 25, 8.0, rest: 60, lb: 25, notes: "ALL CLEAN REPS."),
                ]),
            ],
            createdAt: now,
            updatedAt: now
        )
    }

    static func createHybrid(profileId: String, active: Bool, now: Date) -> Routine {
        Routine(
            id: "routine-hybrid",
            profileId: profileId,
            name: "The Hybrid (4 Días)",
            description: "Upper/Lower 4 días de alta eficiencia para fuerza e hipertrofia.",
            scheduleNote: "Upper A · Lower A · Descanso · Upper B · Lower B",
            active: active,
            days: [
                RoutineDay(id: "hyb-1", name: "Día 1 - Upper A", order: 1, targetMinMinutes: 60, targetMaxMinutes: 80, restDaysAfter: 0, cardioNote: nil, exercises: [
                    re("hyb-1-1", "bench_press", 1, .tripleProgression, 3, 4, 6, 10, 8.5, rest: 150),
                    re("hyb-1-2", "weighted_pullup", 2, .tripleProgression, 3, 4, 6, 10, 8.5, rest: 150),
                    re("hyb-1-3", "seated_db_ohp", 3, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120),
                    re("hyb-1-4", "cable_row", 4, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 90),
                    re("hyb-1-5", "hammer_curl", 5, .doubleProgression, 3, 3, 10, 14, 8.5, rest: 60),
                ]),
                RoutineDay(id: "hyb-2", name: "Día 2 - Lower A", order: 2, targetMinMinutes: 60, targetMaxMinutes: 80, restDaysAfter: 1, cardioNote: nil, exercises: [
                    re("hyb-2-1", "back_squat", 1, .tripleProgression, 3, 4, 5, 8, 8.5, rest: 180),
                    re("hyb-2-2", "rdl_barbell", 2, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 150),
                    re("hyb-2-3", "leg_press", 3, .dynamicDouble, 3, 3, 10, 15, 8.5, rest: 120),
                    re("hyb-2-4", "standing_calf_raise", 4, .doubleProgression, 3, 4, 10, 15, 9.0, rest: 60),
                    re("hyb-2-5", "cable_crunch", 5, .doubleProgression, 3, 3, 12, 16, 8.5, rest: 60),
                ]),
                RoutineDay(id: "hyb-3", name: "Día 3 - Upper B", order: 3, targetMinMinutes: 60, targetMaxMinutes: 80, restDaysAfter: 0, cardioNote: nil, exercises: [
                    re("hyb-3-1", "incline_db_press", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 120),
                    re("hyb-3-2", "barbell_row", 2, .dynamicDouble, 3, 4, 6, 10, 8.5, rest: 150),
                    re("hyb-3-3", "lateral_raise", 3, .doubleProgression, 3, 4, 12, 16, 8.5, rest: 60),
                    re("hyb-3-4", "reverse_pec_deck", 4, .doubleProgression, 3, 4, 12, 16, 8.5, rest: 60),
                    re("hyb-3-5", "triceps_pushdown", 5, .doubleProgression, 3, 3, 10, 15, 8.5, rest: 60),
                ]),
                RoutineDay(id: "hyb-4", name: "Día 4 - Lower B", order: 4, targetMinMinutes: 60, targetMaxMinutes: 80, restDaysAfter: 2, cardioNote: nil, exercises: [
                    re("hyb-4-1", "hip_thrust", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 150),
                    re("hyb-4-2", "bulgarian_split_squat", 2, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120),
                    re("hyb-4-3", "lying_leg_curl", 3, .dynamicDouble, 3, 3, 10, 14, 8.5, rest: 90),
                    re("hyb-4-4", "leg_extension", 4, .doubleProgression, 3, 3, 12, 15, 8.5, rest: 90),
                    re("hyb-4-5", "back_extension", 5, .doubleProgression, 3, 3, 12, 15, 8.0, rest: 75),
                ]),
            ],
            createdAt: now,
            updatedAt: now
        )
    }

    static func createRaider(profileId: String, active: Bool, now: Date) -> Routine {
        Routine(
            id: "routine-raider-2025",
            profileId: profileId,
            name: "Raider 2025",
            description: "Programa clásico 4 días con Top Set + Back-offs y Triple Progresión.",
            scheduleNote: "4 días/semana · Ondas de fuerza",
            active: active,
            days: [
                RoutineDay(id: "rai-1", name: "Día 1 - Torso Fuerza", order: 1, targetMinMinutes: 60, targetMaxMinutes: 85, restDaysAfter: 0, cardioNote: nil, exercises: [
                    re("rai-1-1", "bench_press", 1, .topSetBackoff, 3, 4, 5, 8, 8.5, rest: 180),
                    re("rai-1-2", "barbell_row", 2, .tripleProgression, 3, 4, 6, 10, 8.5, rest: 150),
                    re("rai-1-3", "seated_db_ohp", 3, .tripleProgression, 3, 4, 8, 12, 8.5, rest: 120),
                    re("rai-1-4", "ez_bar_curl", 4, .doubleProgression, 3, 4, 8, 12, 8.5, rest: 75),
                ]),
                RoutineDay(id: "rai-2", name: "Día 2 - Pierna Fuerza", order: 2, targetMinMinutes: 60, targetMaxMinutes: 85, restDaysAfter: 1, cardioNote: nil, exercises: [
                    re("rai-2-1", "back_squat", 1, .topSetBackoff, 3, 4, 5, 8, 8.5, rest: 180),
                    re("rai-2-2", "rdl_barbell", 2, .tripleProgression, 3, 4, 6, 10, 8.5, rest: 150),
                    re("rai-2-3", "leg_extension", 3, .doubleProgression, 3, 3, 10, 15, 8.5, rest: 90),
                    re("rai-2-4", "standing_calf_raise", 4, .doubleProgression, 3, 4, 10, 15, 9.0, rest: 60),
                ]),
            ],
            createdAt: now,
            updatedAt: now
        )
    }

    static func createIsaBLUL(profileId: String, active: Bool, now: Date) -> Routine {
        Routine(
            id: "routine-isa-bl-u-l",
            profileId: profileId,
            name: "BL + U + L (Isa)",
            description: "Enfoque glúteo/pierna + torso con progresión limpia en kg y cardio Zona 2.",
            scheduleNote: "4 plantillas · Glúteo/Pierna · Upper · Lower",
            active: active,
            days: [
                RoutineDay(id: "isa-1", name: "Día 1 - Butt & Legs", order: 1, targetMinMinutes: 55, targetMaxMinutes: 75, restDaysAfter: 0, cardioNote: "Opcional: 15 min caminata inclinada Zona 2.", exercises: [
                    re("isa-1-1", "hip_thrust", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 150, kg: 60),
                    re("isa-1-2", "bulgarian_split_squat", 2, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120, kg: 20),
                    re("isa-1-3", "rdl_cable", 3, .dynamicDouble, 3, 3, 10, 12, 8.5, rest: 120, kg: 35),
                    re("isa-1-4", "hip_abduction", 4, .doubleProgression, 3, 4, 12, 18, 9.0, rest: 60, kg: 45),
                    re("isa-1-5", "cable_glute_kickback", 5, .doubleProgression, 3, 3, 12, 15, 8.5, rest: 60, kg: 15),
                ]),
                RoutineDay(id: "isa-2", name: "Día 2 - Upper", order: 2, targetMinMinutes: 50, targetMaxMinutes: 70, restDaysAfter: 1, cardioNote: nil, exercises: [
                    re("isa-2-1", "lat_pulldown", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 120, kg: 35),
                    re("isa-2-2", "incline_db_press", 2, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120, kg: 12),
                    re("isa-2-3", "cable_row", 3, .dynamicDouble, 3, 3, 10, 14, 8.5, rest: 90, kg: 30),
                    re("isa-2-4", "lateral_raise", 4, .doubleProgression, 3, 4, 12, 16, 8.5, rest: 60, kg: 5),
                    re("isa-2-5", "face_pull", 5, .doubleProgression, 3, 3, 12, 18, 8.5, rest: 60, kg: 18),
                ]),
                RoutineDay(id: "isa-3", name: "Día 3 - Lower (Quads & Glúteo)", order: 3, targetMinMinutes: 55, targetMaxMinutes: 75, restDaysAfter: 1, cardioNote: "Cardio Zona 2: 20 min escaladora o caminata inclinada.", exercises: [
                    re("isa-3-1", "leg_press", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 150, kg: 90),
                    re("isa-3-2", "step_up", 2, .dynamicDouble, 3, 3, 10, 12, 8.5, rest: 120, kg: 16),
                    re("isa-3-3", "lying_leg_curl", 3, .dynamicDouble, 3, 3, 10, 14, 8.5, rest: 90, kg: 30),
                    re("isa-3-4", "leg_extension", 4, .timedReps, 1, 1, 30, 40, 9.0, rest: 60, kg: 25, notes: "Cashout 30–40 reps rápidas limpias."),
                    re("isa-3-5", "hip_adduction", 5, .doubleProgression, 3, 3, 12, 16, 8.5, rest: 60, kg: 35),
                ]),
            ],
            createdAt: now,
            updatedAt: now
        )
    }

    static func createIsaBLULASH(profileId: String, active: Bool, now: Date) -> Routine {
        Routine(
            id: "routine-isa-bl-u-la-sh",
            profileId: profileId,
            name: "BL + U + LA + SH (Isa)",
            description: "4 días con Cluster Set en RDL Cable, circuito metabólico y Zona 2.",
            scheduleNote: "4 días/semana · Incluye Cluster Set y Zona 2",
            active: active,
            days: [
                RoutineDay(id: "isab-1", name: "Día 1 - BL + Cluster RDL", order: 1, targetMinMinutes: 55, targetMaxMinutes: 75, restDaysAfter: 0, cardioNote: "Cardio más largo de lo normal: Zona 2 (25–30 min).", exercises: [
                    re("isab-1-1", "hip_thrust", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 150, kg: 60),
                    re("isab-1-2", "rdl_cable", 2, .clusterSet, 1, 1, 10, 15, 9.0, rest: 120, kg: 35, notes: "Cluster set 3–5 min (mini-bloques de 3–5 reps)."),
                    re("isab-1-3", "leg_extension", 3, .timedReps, 1, 1, 30, 40, 9.0, rest: 90, kg: 25),
                    re("isab-1-4", "hip_abduction", 4, .doubleProgression, 3, 4, 15, 20, 9.0, rest: 60, kg: 45),
                ]),
                RoutineDay(id: "isab-2", name: "Día 2 - Upper & Hombros", order: 2, targetMinMinutes: 50, targetMaxMinutes: 65, restDaysAfter: 1, cardioNote: nil, exercises: [
                    re("isab-2-1", "lat_pulldown", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 120, kg: 35),
                    re("isab-2-2", "seated_db_ohp", 2, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120, kg: 10),
                    re("isab-2-3", "cable_lateral_raise", 3, .doubleProgression, 3, 4, 12, 16, 8.5, rest: 60, kg: 5),
                    re("isab-2-4", "reverse_pec_deck", 4, .doubleProgression, 3, 3, 12, 16, 8.5, rest: 60, kg: 20),
                ]),
            ],
            createdAt: now,
            updatedAt: now
        )
    }

    static func createIsaFullBody(profileId: String, active: Bool, now: Date) -> Routine {
        Routine(
            id: "routine-isa-fullbody",
            profileId: profileId,
            name: "FullBody (Isa)",
            description: "3 días: Cadena Anterior, Cadena Posterior y Descanso Pierna.",
            scheduleNote: "3 días/semana · Full Body inteligente",
            active: active,
            days: [
                RoutineDay(id: "isaf-1", name: "Día 1 - Cadena Anterior", order: 1, targetMinMinutes: 50, targetMaxMinutes: 65, restDaysAfter: 1, cardioNote: nil, exercises: [
                    re("isaf-1-1", "leg_press", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 150, kg: 85),
                    re("isaf-1-2", "incline_db_press", 2, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120, kg: 12),
                    re("isaf-1-3", "leg_extension", 3, .doubleProgression, 3, 3, 12, 15, 8.5, rest: 90, kg: 25),
                    re("isaf-1-4", "cable_crunch", 4, .amrapSets, 3, 3, 12, 20, 8.5, rest: 60, kg: 25),
                ]),
                RoutineDay(id: "isaf-2", name: "Día 2 - Cadena Posterior", order: 2, targetMinMinutes: 50, targetMaxMinutes: 65, restDaysAfter: 1, cardioNote: nil, exercises: [
                    re("isaf-2-1", "hip_thrust", 1, .dynamicDouble, 3, 4, 8, 12, 8.5, rest: 150, kg: 60),
                    re("isaf-2-2", "rdl_cable", 2, .dynamicDouble, 3, 3, 10, 12, 8.5, rest: 120, kg: 35),
                    re("isaf-2-3", "lat_pulldown", 3, .dynamicDouble, 3, 3, 10, 12, 8.5, rest: 90, kg: 35),
                    re("isaf-2-4", "face_pull", 4, .doubleProgression, 3, 3, 15, 20, 8.5, rest: 60, kg: 18),
                ]),
                RoutineDay(id: "isaf-3", name: "Día 3 - Descanso Pierna (Upper + Core)", order: 3, targetMinMinutes: 45, targetMaxMinutes: 60, restDaysAfter: 1, cardioNote: "Zona 2 suave: 20 min caminata.", exercises: [
                    re("isaf-3-1", "cable_row", 1, .dynamicDouble, 3, 4, 10, 14, 8.5, rest: 90, kg: 30),
                    re("isaf-3-2", "seated_db_ohp", 2, .dynamicDouble, 3, 3, 8, 12, 8.5, rest: 120, kg: 10),
                    re("isaf-3-3", "lateral_raise", 3, .doubleProgression, 3, 4, 12, 16, 8.5, rest: 60, kg: 5),
                    re("isaf-3-4", "triceps_pushdown", 4, .doubleProgression, 3, 3, 12, 15, 8.5, rest: 60, kg: 18),
                ]),
            ],
            createdAt: now,
            updatedAt: now
        )
    }

    static func createDietaDiciembre(profileId: String, now: Date = Date()) -> DietPlan {
        DietPlan(
            id: "diet-diciembre-\(profileId)",
            profileId: profileId,
            name: "Dieta Diciembre (Control de Grasa)",
            fileName: "Dieta_Diciembre.pdf",
            nutritionist: "Ln. Mariel Espinosa Solis",
            planDate: "04 DICIEMBRE 26",
            durationWeeks: 4,
            goalType: .fatLoss,
            goalLabel: "CONTROL DE GRASA",
            targetCalories: 2150,
            proteinGrams: 196,
            carbsGrams: 193,
            fatGrams: 85,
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
                        "Huevo con vegetales: 1 tz de claras con vegetales (al vapor, ensalada verde, ¼ picados o jugo verde)",
                        "4 tostadas horneadas",
                        "Fruta: 2 kiwis, 1 manzana verde o ½ pera",
                        "Grasas: 1 cdita de aceite + 1 lunita de aguacate · Agua natural",
                    ]
                ),
                DietMeal(
                    id: "meal-2",
                    order: 2,
                    name: "Colación 1",
                    timeWindow: "11:00 – 13:00",
                    equivalents: DietEquivalents(vegetables: 1, fruits: nil, cereals: 1, protein: 3, fats: 1),
                    items: [
                        "1 scoop proteína SF + 1 scoop copeteado creatina (7.5 g) en 400 ml agua",
                        "½ tz de camote cocido o al vapor",
                        "10 almendras",
                    ]
                ),
                DietMeal(
                    id: "meal-3",
                    order: 3,
                    name: "Comida",
                    timeWindow: "2:00 – 4:00",
                    equivalents: DietEquivalents(vegetables: 2, fruits: nil, cereals: 3, protein: 5, fats: 4),
                    items: [
                        "Proteína (200 g crudo / 180 g cocido): pollo blanco, res baja en grasa (2×/sem) o pescados",
                        "Cereales: ¾ tz arroz/quinoa cocida (60 g crudo) o 210 g papa/camote",
                        "Vegetales: ensalada verde, verduras al vapor, nopales, calabacitas o sopa sin grasa",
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

        return [novScan, octScan]
    }
}
