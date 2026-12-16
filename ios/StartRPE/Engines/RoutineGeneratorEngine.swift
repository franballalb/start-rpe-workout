import Foundation

enum RoutineDurationOption: String, CaseIterable, Identifiable {
    case short
    case medium
    case long

    var id: String { rawValue }

    var label: String {
        switch self {
        case .short: return "35–45 min"
        case .medium: return "50–65 min"
        case .long: return "70–90 min"
        }
    }

    var exerciseCount: Int {
        switch self {
        case .short: return 5
        case .medium: return 6
        case .long: return 8
        }
    }

    var minMaxMinutes: (Int, Int) {
        switch self {
        case .short: return (35, 45)
        case .medium: return (50, 65)
        case .long: return (70, 90)
        }
    }
}

enum MuscleFocusOption: String, CaseIterable, Identifiable {
    case back
    case chest
    case shoulders
    case arms
    case quads
    case glutes
    case fatLoss = "fat_loss"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .back: return "Espalda"
        case .chest: return "Pecho"
        case .shoulders: return "Hombros (ant. + post.)"
        case .arms: return "Brazos"
        case .quads: return "Quádriceps"
        case .glutes: return "Glúteos"
        case .fatLoss: return "Pérdida de grasa (Supersets + FC alta)"
        }
    }
}

enum RoutineGeneratorEngine {
    static func generate(
        profileId: String,
        daysPerWeek: Int,
        duration: RoutineDurationOption,
        equipment: Set<Equipment>,
        focuses: Set<MuscleFocusOption>,
        variationSeed: Int,
        customName: String?,
        catalog: [Exercise]
    ) -> Routine {
        let clampedDays = max(2, min(6, daysPerWeek))
        let isFatLoss = focuses.contains(.fatLoss)
        let allowedEq = equipment.isEmpty ? Set([Equipment.bodyweight]) : equipment
        let pool = catalog.filter { allowedEq.contains($0.equipment) }
        let safePool = pool.isEmpty ? catalog : pool

        var focusMuscles: [MuscleGroup] = []
        if focuses.contains(.back) { focusMuscles.append(.back) }
        if focuses.contains(.chest) { focusMuscles.append(.chest) }
        if focuses.contains(.shoulders) { focusMuscles.append(contentsOf: [.shoulders, .rearDelts]) }
        if focuses.contains(.arms) { focusMuscles.append(contentsOf: [.biceps, .triceps]) }
        if focuses.contains(.quads) { focusMuscles.append(.quads) }
        if focuses.contains(.glutes) { focusMuscles.append(.glutes) }

        let dayTemplates = buildTemplates(days: clampedDays, isFatLoss: isFatLoss, focusMuscles: focusMuscles)
        let targetCount = duration.exerciseCount
        let (minMin, maxMin) = duration.minMaxMinutes
        let now = Date()

        var routineDays: [RoutineDay] = []
        for (dIdx, tpl) in dayTemplates.enumerated() {
            var slots = tpl.slots
            // Inyecta músculos prioritarios al inicio si no estaban en el día
            for m in focusMuscles.prefix(2) where !slots.contains(m) {
                slots.insert(m, at: min(2, slots.count))
            }
            let selectedSlots = Array(slots.prefix(targetCount))

            var usedIds = Set<String>()
            var exercises: [RoutineExercise] = []

            for (eIdx, muscle) in selectedSlots.enumerated() {
                let candidates = safePool.filter { $0.muscleGroup == muscle && !usedIds.contains($0.id) }
                let fallback = safePool.filter { !usedIds.contains($0.id) }
                let pickList = candidates.isEmpty ? fallback : candidates
                guard !pickList.isEmpty else { continue }
                let chosen = pickList[(variationSeed + dIdx * 3 + eIdx) % pickList.count]
                usedIds.insert(chosen.id)

                let superset: String? = isFatLoss ? (eIdx < 2 ? "A" : (eIdx < 4 ? "B" : "C")) : nil
                let rest = isFatLoss ? 45 : (eIdx == 0 ? 150 : 90)
                let cfg = ProgressionConfig(
                    kind: eIdx == 0 && !isFatLoss ? .tripleProgression : .dynamicDouble,
                    minSets: 3,
                    maxSets: isFatLoss ? 3 : 4,
                    minReps: isFatLoss ? 10 : (eIdx == 0 ? 6 : 8),
                    maxReps: isFatLoss ? 15 : (eIdx == 0 ? 10 : 12),
                    targetRpe: isFatLoss ? 8.0 : 8.5,
                    requireCleanReps: true,
                    perSetProgression: eIdx > 0
                )

                exercises.append(
                    RoutineExercise(
                        id: "gen-\(UUID().uuidString.prefix(8))",
                        exerciseId: chosen.id,
                        customLabel: nil,
                        order: eIdx + 1,
                        progression: cfg,
                        weightIncrement: nil,
                        initialWeightKg: nil,
                        initialWeightLb: nil,
                        restSeconds: rest,
                        supersetGroup: superset,
                        isCircuit: isFatLoss && eIdx >= 4,
                        trackCircuitTime: isFatLoss && eIdx >= 4,
                        videoUrl: nil,
                        notes: isFatLoss ? "Superserie metabólica · mantén FC alta y descansos cortos." : nil
                    )
                )
            }

            routineDays.append(
                RoutineDay(
                    id: "gen-day-\(UUID().uuidString.prefix(6))",
                    name: tpl.name,
                    order: dIdx + 1,
                    targetMinMinutes: minMin,
                    targetMaxMinutes: maxMin,
                    restDaysAfter: dIdx == dayTemplates.count - 1 ? 1 : 0,
                    cardioNote: isFatLoss ? "Finisher Zona 2: 15–20 min caminata inclinada o bici (115–138 bpm)." : nil,
                    exercises: exercises
                )
            )
        }

        let focusSummary = focuses.isEmpty ? "Balanceada" : focuses.map(\.label).joined(separator: " + ")
        let defaultName = "\(clampedDays)d · \(focusSummary)"
        let finalName = (customName?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false)
            ? customName!.trimmingCharacters(in: .whitespacesAndNewlines)
            : defaultName

        return Routine(
            id: "routine-\(UUID().uuidString.prefix(8))",
            profileId: profileId,
            name: finalName,
            description: "Generada a medida (\(duration.label)\(isFatLoss ? " · Supersets & Zona 2" : "")).",
            scheduleNote: "\(clampedDays) días/semana · Variación #\(variationSeed + 1)",
            active: true,
            days: routineDays,
            createdAt: now,
            updatedAt: now
        )
    }

    private static func buildTemplates(days: Int, isFatLoss: Bool, focusMuscles: [MuscleGroup]) -> [(name: String, slots: [MuscleGroup])] {
        if isFatLoss {
            return (0..<days).map { i in
                let slots: [MuscleGroup] = i % 2 == 0
                    ? [.quads, .back, .chest, .glutes, .shoulders, .abs, .rearDelts, .calves]
                    : [.glutes, .chest, .hamstrings, .back, .rearDelts, .biceps, .triceps, .abs]
                return ("Día \(i + 1) - Metabólico \(i % 2 == 0 ? "A" : "B")", slots)
            }
        }
        switch days {
        case 2:
            return [
                ("Día 1 - Full Body A", [.quads, .chest, .back, .shoulders, .biceps, .abs, .calves, .rearDelts]),
                ("Día 2 - Full Body B", [.glutes, .back, .chest, .hamstrings, .rearDelts, .triceps, .abs, .calves]),
            ]
        case 3:
            return [
                ("Día 1 - Full Body (Anterior)", [.quads, .chest, .shoulders, .triceps, .abs, .calves, .back, .biceps]),
                ("Día 2 - Full Body (Posterior)", [.hamstrings, .back, .glutes, .rearDelts, .biceps, .lowerBack, .abs, .calves]),
                ("Día 3 - Upper & Especialización", [.chest, .back, .shoulders, .glutes, .triceps, .biceps, .rearDelts, .abs]),
            ]
        case 4:
            return [
                ("Día 1 - Upper A", [.chest, .back, .shoulders, .rearDelts, .triceps, .biceps, .back, .abs]),
                ("Día 2 - Lower A", [.quads, .hamstrings, .glutes, .adductors, .calves, .abs, .quads, .lowerBack]),
                ("Día 3 - Upper B", [.back, .chest, .shoulders, .rearDelts, .biceps, .triceps, .chest, .abs]),
                ("Día 4 - Lower B", [.glutes, .quads, .hamstrings, .abductors, .calves, .abs, .glutes, .lowerBack]),
            ]
        case 5:
            let focusDay: [MuscleGroup] = focusMuscles.count >= 2
                ? Array((focusMuscles + [.shoulders, .rearDelts, .triceps, .biceps, .abs, .calves]).prefix(8))
                : [.shoulders, .rearDelts, .back, .chest, .triceps, .biceps, .quads, .abs]
            return [
                ("Día 1 - Lower (Quads)", [.quads, .hamstrings, .glutes, .quads, .calves, .adductors, .abs, .lowerBack]),
                ("Día 2 - Upper Fuerza", [.chest, .back, .shoulders, .rearDelts, .triceps, .biceps, .back, .abs]),
                ("Día 3 - Push & Core", [.chest, .shoulders, .chest, .triceps, .shoulders, .triceps, .abs, .calves]),
                ("Día 4 - Pull & Posterior", [.back, .glutes, .hamstrings, .back, .rearDelts, .biceps, .abductors, .forearms]),
                ("Día 5 - Especialización", focusDay),
            ]
        default:
            return [
                ("Día 1 - Push A", [.chest, .shoulders, .chest, .triceps, .shoulders, .triceps, .abs, .calves]),
                ("Día 2 - Pull A", [.back, .back, .rearDelts, .biceps, .forearms, .back, .abs, .lowerBack]),
                ("Día 3 - Legs A (Quads)", [.quads, .hamstrings, .glutes, .quads, .adductors, .calves, .abs, .lowerBack]),
                ("Día 4 - Push B", [.shoulders, .chest, .shoulders, .triceps, .chest, .triceps, .abs, .calves]),
                ("Día 5 - Pull B", [.back, .rearDelts, .back, .biceps, .rearDelts, .biceps, .forearms, .abs]),
                ("Día 6 - Legs B (Glúteos)", [.glutes, .hamstrings, .quads, .glutes, .abductors, .calves, .abs, .lowerBack]),
            ]
        }
    }
}
