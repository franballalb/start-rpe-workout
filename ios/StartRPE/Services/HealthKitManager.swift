import Foundation
import HealthKit

struct HealthKitSyncBundle {
    var workouts: [WatchWorkoutRecord]
    var dailyEntries: [DailyHealthRecord]
}

enum HealthKitSyncError: LocalizedError {
    case unavailable
    case authorizationFailed(String)

    var errorDescription: String? {
        switch self {
        case .unavailable:
            return "Apple Salud (HealthKit) no está disponible en este dispositivo."
        case .authorizationFailed(let msg):
            return "No se pudo autorizar Apple Salud: \(msg)"
        }
    }
}

/// Integración nativa con Apple HealthKit (iOS 17+):
/// Lee directamente entrenamientos del Apple Watch (con FC promedio/máxima y kcal activas),
/// fases de sueño (Profundo/REM/Core), HRV (SDNN), FC en reposo y pasos.
final class HealthKitManager {
    private let store = HKHealthStore()

    var isAvailable: Bool {
        HKHealthStore.isHealthDataAvailable()
    }

    private var readTypes: Set<HKObjectType> {
        var types: Set<HKObjectType> = [HKObjectType.workoutType()]
        let quantityIds: [HKQuantityTypeIdentifier] = [
            .heartRate,
            .restingHeartRate,
            .heartRateVariabilitySDNN,
            .activeEnergyBurned,
            .stepCount,
            .bodyMass,
        ]
        for id in quantityIds {
            if let q = HKObjectType.quantityType(forIdentifier: id) {
                types.insert(q)
            }
        }
        if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
            types.insert(sleep)
        }
        return types
    }

    func requestAuthorization() async throws {
        guard isAvailable else {
            throw HealthKitSyncError.unavailable
        }
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            store.requestAuthorization(toShare: nil, read: readTypes) { success, error in
                if let error {
                    continuation.resume(throwing: HealthKitSyncError.authorizationFailed(error.localizedDescription))
                } else if success {
                    continuation.resume(returning: ())
                } else {
                    continuation.resume(throwing: HealthKitSyncError.authorizationFailed("Permiso denegado por el usuario."))
                }
            }
        }
    }

    func syncRecentData(profileId: String, daysBack: Int = 21) async throws -> HealthKitSyncBundle {
        try await requestAuthorization()

        let now = Date()
        let start = Calendar.current.date(byAdding: .day, value: -daysBack, to: now) ?? now.addingTimeInterval(-Double(daysBack) * 86400)

        async let workoutsTask = fetchWorkouts(profileId: profileId, start: start, end: now)
        async let sleepTask = fetchSleepByDay(start: start, end: now)
        async let rhrTask = fetchDailyAverage(identifier: .restingHeartRate, unit: HKUnit.count().unitDivided(by: .minute()), start: start, end: now)
        async let hrvTask = fetchDailyAverage(identifier: .heartRateVariabilitySDNN, unit: HKUnit.secondUnit(with: .milli), start: start, end: now)
        async let stepsTask = fetchDailySum(identifier: .stepCount, unit: .count(), start: start, end: now)
        async let activeEnergyTask = fetchDailySum(identifier: .activeEnergyBurned, unit: .kilocalorie(), start: start, end: now)
        async let weightTask = fetchDailyAverage(identifier: .bodyMass, unit: .gramUnit(with: .kilo), start: start, end: now)

        let workouts = (try? await workoutsTask) ?? []
        let sleepMap = (try? await sleepTask) ?? [:]
        let rhrMap = (try? await rhrTask) ?? [:]
        let hrvMap = (try? await hrvTask) ?? [:]
        let stepsMap = (try? await stepsTask) ?? [:]
        let energyMap = (try? await activeEnergyTask) ?? [:]
        let weightMap = (try? await weightTask) ?? [:]

        let allDateKeys = Set(sleepMap.keys)
            .union(rhrMap.keys)
            .union(hrvMap.keys)
            .union(stepsMap.keys)
            .union(energyMap.keys)
            .union(weightMap.keys)

        var entries: [DailyHealthRecord] = []
        for key in allDateKeys.sorted(by: >) {
            let sleep = sleepMap[key]
            entries.append(
                DailyHealthRecord(
                    id: "health:\(profileId):\(key)",
                    profileId: profileId,
                    dateKey: key,
                    sleepDurationMinutes: sleep?.total,
                    sleepDeepMinutes: sleep?.deep,
                    sleepRemMinutes: sleep?.rem,
                    sleepCoreMinutes: sleep?.core,
                    sleepAwakeMinutes: sleep?.awake,
                    restingHeartRate: rhrMap[key].map { Int($0.rounded()) },
                    hrvMs: hrvMap[key].map { Int($0.rounded()) },
                    steps: stepsMap[key].map { Int($0.rounded()) },
                    activeCalories: energyMap[key].map { Int($0.rounded()) },
                    bodyweightKg: weightMap[key].map { ($0 * 10).rounded() / 10 },
                    sourceName: "Apple Salud",
                    updatedAt: now
                )
            )
        }

        return HealthKitSyncBundle(workouts: workouts, dailyEntries: entries)
    }

    // MARK: - Private Queries

    private func fetchWorkouts(profileId: String, start: Date, end: Date) async throws -> [WatchWorkoutRecord] {
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)

        let hkWorkouts: [HKWorkout] = try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(
                sampleType: HKObjectType.workoutType(),
                predicate: predicate,
                limit: 60,
                sortDescriptors: [sort]
            ) { _, samples, error in
                if let error {
                    continuation.resume(throwing: error)
                } else {
                    continuation.resume(returning: (samples as? [HKWorkout]) ?? [])
                }
            }
            store.execute(query)
        }

        let now = Date()
        let bpmUnit = HKUnit.count().unitDivided(by: .minute())
        var records: [WatchWorkoutRecord] = []

        for workout in hkWorkouts {
            let energyType = HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned)
            let hrType = HKQuantityType.quantityType(forIdentifier: .heartRate)

            var activeKcal: Int?
            if let energyType, let stats = workout.statistics(for: energyType), let sum = stats.sumQuantity() {
                activeKcal = Int(sum.doubleValue(for: .kilocalorie()).rounded())
            }

            var avgHr: Int?
            var maxHr: Int?
            var minHr: Int?
            if let hrType, let hrStats = workout.statistics(for: hrType) {
                if let avg = hrStats.averageQuantity() {
                    avgHr = Int(avg.doubleValue(for: bpmUnit).rounded())
                }
                if let max = hrStats.maximumQuantity() {
                    maxHr = Int(max.doubleValue(for: bpmUnit).rounded())
                }
                if let min = hrStats.minimumQuantity() {
                    minHr = Int(min.doubleValue(for: bpmUnit).rounded())
                }
            }

            let distKm = workout.totalDistance.map {
                (($0.doubleValue(for: .meterUnit(with: .kilo))) * 100).rounded() / 100
            }

            records.append(
                WatchWorkoutRecord(
                    id: "hk-\(workout.uuid.uuidString)",
                    profileId: profileId,
                    healthKitUUID: workout.uuid.uuidString,
                    activityType: Self.activityTypeName(workout.workoutActivityType),
                    startedAt: workout.startDate,
                    endedAt: workout.endDate,
                    durationSeconds: max(60, Int(workout.duration.rounded())),
                    activeCalories: activeKcal,
                    totalCalories: nil,
                    avgHeartRate: avgHr,
                    maxHeartRate: maxHr,
                    minHeartRate: minHr,
                    distanceKm: (distKm ?? 0) > 0 ? distKm : nil,
                    sourceName: workout.sourceRevision.source.name,
                    linkedSessionId: nil,
                    importedAt: now
                )
            )
        }

        return records
    }

    private struct SleepSummary {
        var total: Int = 0
        var deep: Int = 0
        var rem: Int = 0
        var core: Int = 0
        var awake: Int = 0
    }

    private func fetchSleepByDay(start: Date, end: Date) async throws -> [String: SleepSummary] {
        guard let sleepType = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else {
            return [:]
        }
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: [])
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)

        let samples: [HKCategorySample] = try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(
                sampleType: sleepType,
                predicate: predicate,
                limit: HKObjectQueryNoLimit,
                sortDescriptors: [sort]
            ) { _, result, error in
                if let error {
                    continuation.resume(throwing: error)
                } else {
                    continuation.resume(returning: (result as? [HKCategorySample]) ?? [])
                }
            }
            store.execute(query)
        }

        var map: [String: SleepSummary] = [:]
        for sample in samples {
            let mins = max(0, Int(sample.endDate.timeIntervalSince(sample.startDate) / 60))
            guard mins > 0 else { continue }
            let dayKey = DateKeyFormatter.localDateKey(from: sample.endDate)
            var bucket = map[dayKey] ?? SleepSummary()

            if let value = HKCategoryValueSleepAnalysis(rawValue: sample.value) {
                switch value {
                case .asleepDeep:
                    bucket.deep += mins
                    bucket.total += mins
                case .asleepREM:
                    bucket.rem += mins
                    bucket.total += mins
                case .asleepCore, .asleepUnspecified:
                    bucket.core += mins
                    bucket.total += mins
                case .awake:
                    bucket.awake += mins
                default:
                    break
                }
            }
            map[dayKey] = bucket
        }

        return map.filter { $0.value.total > 0 }
    }

    private func fetchDailyAverage(
        identifier: HKQuantityTypeIdentifier,
        unit: HKUnit,
        start: Date,
        end: Date
    ) async throws -> [String: Double] {
        guard let qType = HKQuantityType.quantityType(forIdentifier: identifier) else {
            return [:]
        }
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let anchor = Calendar.current.startOfDay(for: end)
        let interval = DateComponents(day: 1)

        return try await withCheckedThrowingContinuation { continuation in
            let query = HKStatisticsCollectionQuery(
                quantityType: qType,
                quantitySamplePredicate: predicate,
                options: .discreteAverage,
                anchorDate: anchor,
                intervalComponents: interval
            )
            query.initialResultsHandler = { _, collection, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                var out: [String: Double] = [:]
                collection?.enumerateStatistics(from: start, to: end) { stats, _ in
                    if let avg = stats.averageQuantity() {
                        let key = DateKeyFormatter.localDateKey(from: stats.startDate)
                        out[key] = avg.doubleValue(for: unit)
                    }
                }
                continuation.resume(returning: out)
            }
            store.execute(query)
        }
    }

    private func fetchDailySum(
        identifier: HKQuantityTypeIdentifier,
        unit: HKUnit,
        start: Date,
        end: Date
    ) async throws -> [String: Double] {
        guard let qType = HKQuantityType.quantityType(forIdentifier: identifier) else {
            return [:]
        }
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        let anchor = Calendar.current.startOfDay(for: end)
        let interval = DateComponents(day: 1)

        return try await withCheckedThrowingContinuation { continuation in
            let query = HKStatisticsCollectionQuery(
                quantityType: qType,
                quantitySamplePredicate: predicate,
                options: .cumulativeSum,
                anchorDate: anchor,
                intervalComponents: interval
            )
            query.initialResultsHandler = { _, collection, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                var out: [String: Double] = [:]
                collection?.enumerateStatistics(from: start, to: end) { stats, _ in
                    if let sum = stats.sumQuantity() {
                        let key = DateKeyFormatter.localDateKey(from: stats.startDate)
                        let v = sum.doubleValue(for: unit)
                        if v > 0 { out[key] = v }
                    }
                }
                continuation.resume(returning: out)
            }
            store.execute(query)
        }
    }

    private static func activityTypeName(_ type: HKWorkoutActivityType) -> String {
        switch type {
        case .traditionalStrengthTraining: return "Traditional Strength Training"
        case .functionalStrengthTraining: return "Functional Strength Training"
        case .highIntensityIntervalTraining: return "HIIT"
        case .coreTraining: return "Core Training"
        case .walking: return "Walking"
        case .running: return "Running"
        case .cycling: return "Cycling"
        case .stairClimbing: return "Stair Climbing"
        case .elliptical: return "Elliptical"
        case .rowing: return "Rowing"
        case .swimming: return "Swimming"
        case .yoga: return "Yoga"
        case .pilates: return "Pilates"
        case .mixedCardio: return "Mixed Cardio"
        default: return "Entrenamiento Apple Watch"
        }
    }
}
