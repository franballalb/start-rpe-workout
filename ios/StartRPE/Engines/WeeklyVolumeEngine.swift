import Foundation

struct MuscleVolumeStat: Identifiable, Hashable {
    var id: String { muscleGroup.rawValue }
    let muscleGroup: MuscleGroup
    let workingSets: Int
    let minTarget: Int
    let maxTarget: Int
    let isCoreGroup: Bool

    enum Status: String {
        case low = "Bajo"
        case optimal = "Óptimo"
        case high = "Alto"
    }

    var status: Status {
        if workingSets < minTarget { return .low }
        if workingSets > maxTarget { return .high }
        return .optimal
    }

    var progressRatio: Double {
        guard minTarget > 0 else { return 0 }
        return min(1.0, Double(workingSets) / Double(minTarget))
    }
}

struct WeeklyVolumeReport: Hashable {
    let totalWorkingSets: Int
    let totalWarmupSets: Int
    let sessionCount: Int
    let muscleStats: [MuscleVolumeStat]
    let nextWeekPriorities: [MuscleVolumeStat]
    let summaryNote: String
}

enum WeeklyVolumeEngine {
    /// Grupos musculares principales evaluados cada semana bajo rangos ACSM 2026.
    static let coreTargets: [(MuscleGroup, Int, Int)] = [
        (.chest, 10, 18),
        (.back, 10, 18),
        (.quads, 10, 18),
        (.hamstrings, 10, 18),
        (.glutes, 8, 16),
        (.shoulders, 10, 18),
        (.rearDelts, 6, 14),
        (.biceps, 6, 14),
        (.triceps, 6, 14),
        (.calves, 6, 12),
        (.abs, 6, 12),
    ]

    static func evaluate(
        sessions: [WorkoutSession],
        exercises: [Exercise],
        now: Date = Date()
    ) -> WeeklyVolumeReport {
        let cal = Calendar.current
        let cutoff = cal.date(byAdding: .day, value: -7, to: now) ?? now.addingTimeInterval(-7 * 86400)
        let recent = sessions.filter { $0.startedAt >= cutoff }
        let exById = Dictionary(uniqueKeysWithValues: exercises.map { ($0.id, $0) })

        var counts: [MuscleGroup: Int] = [:]
        var totalWorking = 0
        var totalWarmup = 0

        for session in recent {
            for set in session.sets {
                if set.type == .warmup {
                    totalWarmup += 1
                    continue
                }
                guard set.reps > 0 else { continue }
                totalWorking += 1
                if let ex = exById[set.exerciseId] {
                    counts[ex.muscleGroup, default: 0] += 1
                }
            }
        }

        var stats: [MuscleVolumeStat] = coreTargets.map { group, lo, hi in
            MuscleVolumeStat(
                muscleGroup: group,
                workingSets: counts[group] ?? 0,
                minTarget: lo,
                maxTarget: hi,
                isCoreGroup: true
            )
        }

        // Añadir músculos secundarios si tuvieron series esta semana (aductores, abductores, etc.)
        let coreSet = Set(coreTargets.map(\.0))
        for (group, sets) in counts where !coreSet.contains(group) && sets > 0 {
            stats.append(
                MuscleVolumeStat(
                    muscleGroup: group,
                    workingSets: sets,
                    minTarget: 4,
                    maxTarget: 12,
                    isCoreGroup: false
                )
            )
        }

        // Ordenar por series realizadas desc, luego por nombre
        stats.sort {
            if $0.workingSets != $1.workingSets { return $0.workingSets > $1.workingSets }
            return $0.muscleGroup.displayName < $1.muscleGroup.displayName
        }

        // Prioridades para la próxima semana: los 3 músculos principales más rezagados (< minTarget)
        let underWorked = stats
            .filter { $0.isCoreGroup && $0.workingSets < $0.minTarget }
            .sorted {
                if $0.progressRatio != $1.progressRatio { return $0.progressRatio < $1.progressRatio }
                return $0.workingSets < $1.workingSets
            }
        let priorities = Array(underWorked.prefix(3))

        let note: String
        if recent.isEmpty {
            note = "Aún no hay sesiones registradas en los últimos 7 días. Al guardar tus entrenos verás tu balance muscular y prioridades."
        } else if priorities.isEmpty {
            note = "Balance semanal excelente: todos los grupos principales cumplieron el mínimo óptimo ACSM 2026."
        } else {
            let names = priorities.map { "\($0.muscleGroup.displayName) (\($0.workingSets)/\($0.minTarget))" }.joined(separator: ", ")
            note = "Prioriza la próxima semana: \(names). Colócalos al inicio de tus sesiones o suma +2–3 series limpias."
        }

        return WeeklyVolumeReport(
            totalWorkingSets: totalWorking,
            totalWarmupSets: totalWarmup,
            sessionCount: recent.count,
            muscleStats: stats,
            nextWeekPriorities: priorities,
            summaryNote: note
        )
    }
}
