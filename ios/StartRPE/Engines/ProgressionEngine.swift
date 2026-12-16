import Foundation

enum ProgressionAction: String {
    case startBaseline
    case increaseReps
    case increaseSets
    case increaseWeight
    case increaseWeightPerSet
    case improveRepQuality
    case hold
    case deload
}

struct ProgressionRecommendation {
    let action: ProgressionAction
    let suggestedWeight: Double?
    let suggestedPerSetWeights: [Double]?
    let suggestedSets: Int
    let minReps: Int
    let maxReps: Int
    let targetRpe: Double
    let isDeloadApplied: Bool
    let reason: String
}

enum ProgressionEngine {
    static func roundToStep(_ value: Double, step: Double) -> Double {
        guard step > 0 else { return value }
        return (value / step).rounded() * step
    }

    static func estimate1RM(weight: Double, reps: Int) -> Double {
        guard weight > 0, reps > 0 else { return 0 }
        if reps == 1 { return weight }
        return ((weight * (1.0 + Double(reps) / 30.0)) * 10).rounded() / 10
    }

    static func evaluate(
        routineExercise: RoutineExercise,
        exercise: Exercise?,
        unit: WeightUnit,
        rpeTolerance: Double,
        sessionDeload: Bool,
        recentSessions: [[SetLog]]
    ) -> ProgressionRecommendation {
        let cfg = routineExercise.progression
        let inc = routineExercise.weightIncrement ?? exercise?.increment(for: unit) ?? (unit == .kg ? 2.5 : 5.0)
        let presetWeight = unit == .kg ? routineExercise.initialWeightKg : routineExercise.initialWeightLb

        let lastWorking = recentSessions.first?.filter { $0.type != .warmup } ?? []

        if lastWorking.isEmpty {
            let startWeight = sessionDeload ? presetWeight.map { roundToStep($0 * 0.9, step: inc) } : presetWeight
            let sets = sessionDeload ? max(1, cfg.minSets - 1) : cfg.minSets
            return ProgressionRecommendation(
                action: sessionDeload ? .deload : .startBaseline,
                suggestedWeight: startWeight,
                suggestedPerSetWeights: nil,
                suggestedSets: sets,
                minReps: cfg.minReps,
                maxReps: cfg.maxReps,
                targetRpe: sessionDeload ? max(6.5, cfg.targetRpe - 1.0) : cfg.targetRpe,
                isDeloadApplied: sessionDeload,
                reason: sessionDeload
                    ? "Descarga puntual (−10% carga y menos series) para recuperar sin perder técnica."
                    : "Primera sesión: encuentra un peso para \(cfg.minReps)–\(cfg.maxReps) reps a RPE \(String(format: "%.1f", cfg.targetRpe))."
            )
        }

        let weights = lastWorking.map(\.weight)
        let baseWeight = weights.max() ?? 0
        let rpes = lastWorking.compactMap(\.rpe)
        let avgRpe = rpes.isEmpty ? nil : rpes.reduce(0, +) / Double(rpes.count)
        let maxRpe = rpes.max()
        let hasSloppy = lastWorking.contains { $0.repQuality == .sloppy }
        let rpe10Brake = (maxRpe ?? 0) >= 10.0

        if sessionDeload {
            return ProgressionRecommendation(
                action: .deload,
                suggestedWeight: roundToStep(baseWeight * 0.9, step: inc),
                suggestedPerSetWeights: nil,
                suggestedSets: max(1, lastWorking.count - 1),
                minReps: cfg.minReps,
                maxReps: cfg.maxReps,
                targetRpe: max(6.5, cfg.targetRpe - 1.0),
                isDeloadApplied: true,
                reason: "Deload −10% activo: conserva técnica limpia y baja fatiga sistémica."
            )
        }

        if rpe10Brake {
            return ProgressionRecommendation(
                action: .hold,
                suggestedWeight: baseWeight,
                suggestedPerSetWeights: nil,
                suggestedSets: lastWorking.count,
                minReps: cfg.minReps,
                maxReps: cfg.maxReps,
                targetRpe: cfg.targetRpe,
                isDeloadApplied: false,
                reason: "Freno RPE 10: la última sesión llegó al fallo. Consolida \(Int(baseWeight)) \(unit.label) a RPE \(String(format: "%.1f", cfg.targetRpe))."
            )
        }

        let rpeWithinLimit = (avgRpe ?? cfg.targetRpe) <= cfg.targetRpe + rpeTolerance

        // Dynamic Double Progression (Q1 Beast Slayer): sube peso de forma independiente por serie
        if cfg.kind == .dynamicDouble && cfg.perSetProgression {
            var perSet: [Double] = []
            var anyBumped = false
            for set in lastWorking {
                let setRpeOk = (set.rpe ?? cfg.targetRpe) <= cfg.targetRpe + rpeTolerance
                if set.reps >= cfg.maxReps && setRpeOk && set.repQuality == .clean {
                    perSet.append(roundToStep(set.weight + inc, step: inc))
                    anyBumped = true
                } else {
                    perSet.append(set.weight)
                }
            }
            if anyBumped {
                return ProgressionRecommendation(
                    action: .increaseWeightPerSet,
                    suggestedWeight: perSet.first,
                    suggestedPerSetWeights: perSet,
                    suggestedSets: lastWorking.count,
                    minReps: cfg.minReps,
                    maxReps: cfg.maxReps,
                    targetRpe: cfg.targetRpe,
                    isDeloadApplied: false,
                    reason: "DDP por serie: sube +\(inc) \(unit.label) solo en las series que alcanzaron \(cfg.maxReps) reps limpias."
                )
            }
        }

        let allHitMax = lastWorking.allSatisfy { $0.reps >= cfg.maxReps }

        if allHitMax && rpeWithinLimit {
            if cfg.requireCleanReps && hasSloppy {
                return ProgressionRecommendation(
                    action: .improveRepQuality,
                    suggestedWeight: baseWeight,
                    suggestedPerSetWeights: nil,
                    suggestedSets: lastWorking.count,
                    minReps: cfg.minReps,
                    maxReps: cfg.maxReps,
                    targetRpe: cfg.targetRpe,
                    isDeloadApplied: false,
                    reason: "Llegaste a \(cfg.maxReps) reps pero con series sucias. Consolida el peso hasta lograr todas limpias."
                )
            }

            if cfg.kind == .tripleProgression && lastWorking.count < cfg.maxSets {
                return ProgressionRecommendation(
                    action: .increaseSets,
                    suggestedWeight: baseWeight,
                    suggestedPerSetWeights: nil,
                    suggestedSets: lastWorking.count + 1,
                    minReps: cfg.minReps,
                    maxReps: cfg.maxReps,
                    targetRpe: cfg.targetRpe,
                    isDeloadApplied: false,
                    reason: "Triple Progresión: completaste \(cfg.maxReps) reps limpias. Suma +1 serie (\(lastWorking.count + 1) series)."
                )
            }

            let nextWeight = roundToStep(baseWeight + inc, step: inc)
            return ProgressionRecommendation(
                action: .increaseWeight,
                suggestedWeight: nextWeight,
                suggestedPerSetWeights: nil,
                suggestedSets: cfg.minSets,
                minReps: cfg.minReps,
                maxReps: cfg.maxReps,
                targetRpe: cfg.targetRpe,
                isDeloadApplied: false,
                reason: "Topaste \(cfg.maxReps) reps a buen RPE: sube a \(nextWeight) \(unit.label) (+\(inc) \(unit.label))."
            )
        }

        if !rpeWithinLimit {
            return ProgressionRecommendation(
                action: .hold,
                suggestedWeight: baseWeight,
                suggestedPerSetWeights: nil,
                suggestedSets: lastWorking.count,
                minReps: cfg.minReps,
                maxReps: cfg.maxReps,
                targetRpe: cfg.targetRpe,
                isDeloadApplied: false,
                reason: "RPE promedio (\(String(format: "%.1f", avgRpe ?? 0))) arriba del objetivo: consolida \(baseWeight) \(unit.label)."
            )
        }

        return ProgressionRecommendation(
            action: .increaseReps,
            suggestedWeight: baseWeight,
            suggestedPerSetWeights: nil,
            suggestedSets: max(cfg.minSets, lastWorking.count),
            minReps: cfg.minReps,
            maxReps: cfg.maxReps,
            targetRpe: cfg.targetRpe,
            isDeloadApplied: false,
            reason: "Mantén \(baseWeight) \(unit.label) y busca sumar +1–2 reps limpias hacia \(cfg.maxReps)."
        )
    }

    static func computePRScoreboard(sessions: [WorkoutSession], profileId: String) -> [PRRecord] {
        let benchmarks = [1, 3, 5, 8, 10, 12, 15]
        var best: [String: PRRecord] = [:]

        for session in sessions where session.profileId == profileId {
            for set in session.sets where set.type != .warmup && set.weight > 0 && set.reps > 0 {
                let bucket = benchmarks.last(where: { $0 <= set.reps }) ?? 1
                let key = "\(set.exerciseId)-\(bucket)"
                let e1rm = estimate1RM(weight: set.weight, reps: set.reps)
                let candidate = PRRecord(
                    profileId: profileId,
                    exerciseId: set.exerciseId,
                    reps: bucket,
                    weight: set.weight,
                    unit: session.unit,
                    date: session.startedAt,
                    estimated1RM: e1rm
                )
                if let current = best[key] {
                    if candidate.weight > current.weight || (candidate.weight == current.weight && candidate.estimated1RM > current.estimated1RM) {
                        best[key] = candidate
                    }
                } else {
                    best[key] = candidate
                }
            }
        }
        return best.values.sorted { $0.estimated1RM > $1.estimated1RM }
    }
}
