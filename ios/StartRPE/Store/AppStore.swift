import Foundation
import Observation

@Observable
@MainActor
final class AppStore {
    var db: AppDatabase
    var selectedTab: AppTab = .train
    var healthSection: HealthSection = .coach
    var selectedDayId: String = ""
    var sessionDeload: Bool = false
    var isSyncingHealthKit: Bool = false
    var toastMessage: String?

    private let healthKit = HealthKitManager()
    private let storageURL: URL?

    enum AppTab: Int, Hashable {
        case train
        case routines
        case health
        case prs
        case history
    }

    enum HealthSection: String, CaseIterable, Identifiable {
        case coach = "Coach"
        case watch = "Watch"
        case diet = "Dieta"
        case inBody = "InBody"

        var id: String { rawValue }
    }

    init(inMemory: Bool = false) {
        if inMemory {
            self.storageURL = nil
            self.db = SeedData.createInitialDatabase()
        } else {
            let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            let dir = support?.appendingPathComponent("StartRPE", isDirectory: true)
            if let dir {
                try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            }
            let fileURL = dir?.appendingPathComponent("start_rpe_db.json")
            self.storageURL = fileURL
            if let fileURL, let data = try? Data(contentsOf: fileURL),
               var decoded = try? JSONDecoder().decode(AppDatabase.self, from: data),
               !decoded.profiles.isEmpty {
                if decoded.schemaVersion < 2 && decoded.inBodyScans.isEmpty {
                    decoded.inBodyScans = SeedData.createInitialInBodyScans(profileId: SeedData.profile1Id)
                    decoded.schemaVersion = 2
                }
                self.db = decoded
            } else {
                self.db = SeedData.createInitialDatabase()
                saveToDisk()
            }
        }
        syncSelectedDay()
    }

    // MARK: - Active Profile Scoped Views

    var activeProfile: UserProfile {
        db.profiles.first { $0.id == db.activeProfileId } ?? db.profiles[0]
    }

    var profileRoutines: [Routine] {
        db.routines.filter { $0.profileId == activeProfile.id }
    }

    var activeRoutine: Routine? {
        profileRoutines.first { $0.active } ?? profileRoutines.first
    }

    var activeDay: RoutineDay? {
        guard let routine = activeRoutine else { return nil }
        return routine.days.first { $0.id == selectedDayId } ?? routine.days.first
    }

    var profileSessions: [WorkoutSession] {
        db.sessions
            .filter { $0.profileId == activeProfile.id }
            .sorted { $0.startedAt > $1.startedAt }
    }

    var profileWatchWorkouts: [WatchWorkoutRecord] {
        db.watchWorkouts
            .filter { $0.profileId == activeProfile.id }
            .sorted { $0.startedAt > $1.startedAt }
    }

    var profileDailyHealth: [DailyHealthRecord] {
        db.dailyHealth
            .filter { $0.profileId == activeProfile.id }
            .sorted { $0.dateKey > $1.dateKey }
    }

    var profileDietPlans: [DietPlan] {
        db.dietPlans
            .filter { $0.profileId == activeProfile.id }
            .sorted { ($0.active ? 0 : 1, $1.updatedAt) < ($1.active ? 0 : 1, $0.updatedAt) }
    }

    var activeDietPlan: DietPlan? {
        profileDietPlans.first { $0.active } ?? profileDietPlans.first
    }

    var profileInBodyScans: [InBodyScan] {
        db.inBodyScans
            .filter { $0.profileId == activeProfile.id }
            .sorted { $0.measuredAt > $1.measuredAt }
    }

    var latestInBodyScan: InBodyScan? {
        profileInBodyScans.first
    }

    var previousInBodyScan: InBodyScan? {
        profileInBodyScans.dropFirst().first
    }

    var todayDateKey: String {
        DateKeyFormatter.localDateKey()
    }

    var todayHealthRecord: DailyHealthRecord? {
        profileDailyHealth.first { $0.dateKey == todayDateKey }
    }

    var bevelReport: BevelHealthReport {
        HealthCoachEngine.evaluate(
            profile: activeProfile,
            dailyHealth: profileDailyHealth,
            watchWorkouts: profileWatchWorkouts,
            sessions: profileSessions,
            activeDiet: activeDietPlan,
            activeDay: activeDay,
            inBodyScans: profileInBodyScans
        )
    }

    var profilePRs: [PRRecord] {
        ProgressionEngine.computePRScoreboard(sessions: db.sessions, profileId: activeProfile.id)
    }

    func exercise(byId id: String) -> Exercise? {
        db.exercises.first { $0.id == id }
    }

    func linkedWatchWorkout(forSessionId sessionId: String) -> WatchWorkoutRecord? {
        profileWatchWorkouts.first { $0.linkedSessionId == sessionId }
    }

    // MARK: - Profile & Routine Actions

    func switchProfile(to profileId: String) {
        guard db.profiles.contains(where: { $0.id == profileId }) else { return }
        db.activeProfileId = profileId
        sessionDeload = false
        syncSelectedDay()
        saveToDisk()
        notify("Perfil activo: \(activeProfile.name)")
    }

    func setActiveRoutine(_ routineId: String) {
        let now = Date()
        for idx in db.routines.indices where db.routines[idx].profileId == activeProfile.id {
            db.routines[idx].active = (db.routines[idx].id == routineId)
            db.routines[idx].updatedAt = now
        }
        syncSelectedDay()
        saveToDisk()
    }

    func saveGeneratedRoutine(_ routine: Routine) {
        for idx in db.routines.indices where db.routines[idx].profileId == activeProfile.id {
            db.routines[idx].active = false
        }
        db.routines.insert(routine, at: 0)
        syncSelectedDay()
        saveToDisk()
        notify("Rutina \"\(routine.name)\" activada.")
    }

    func deleteRoutine(_ routineId: String) {
        db.routines.removeAll { $0.id == routineId }
        if activeRoutine == nil, let firstIdx = db.routines.firstIndex(where: { $0.profileId == activeProfile.id }) {
            db.routines[firstIdx].active = true
        }
        syncSelectedDay()
        saveToDisk()
    }

    // MARK: - Progression & Session Logging

    func recommendation(for routineExercise: RoutineExercise) -> ProgressionRecommendation {
        let recentSets: [[SetLog]] = profileSessions
            .filter { $0.completedAt != nil && !$0.isDeload }
            .compactMap { session in
                let matched = session.sets.filter {
                    $0.routineExerciseId == routineExercise.id || $0.exerciseId == routineExercise.exerciseId
                }
                return matched.isEmpty ? nil : matched
            }

        return ProgressionEngine.evaluate(
            routineExercise: routineExercise,
            exercise: exercise(byId: routineExercise.exerciseId),
            unit: activeProfile.weightUnit,
            rpeTolerance: activeProfile.rpeTolerance,
            sessionDeload: sessionDeload,
            recentSessions: recentSets
        )
    }

    func saveWorkoutSession(day: RoutineDay, routine: Routine, sets: [SetLog], elapsedSeconds: Int?) {
        guard !sets.isEmpty else {
            notify("Registra al menos una serie antes de guardar.")
            return
        }
        let now = Date()
        let session = WorkoutSession(
            id: "sess-\(UUID().uuidString.prefix(8))",
            profileId: activeProfile.id,
            routineId: routine.id,
            routineDayId: day.id,
            routineDayName: day.name,
            startedAt: now.addingTimeInterval(-Double(elapsedSeconds ?? 3600)),
            completedAt: now,
            unit: activeProfile.weightUnit,
            isDeload: sessionDeload,
            elapsedSeconds: elapsedSeconds,
            notes: nil,
            sets: sets
        )
        db.sessions.insert(session, at: 0)
        let linked = autoLinkWatchWorkouts(forProfileId: activeProfile.id)
        sessionDeload = false
        saveToDisk()
        notify("Sesión \"\(day.name)\" guardada (\(sets.count) series\(linked > 0 ? " · Apple Watch vinculado" : "")).")
    }

    func deleteSession(_ sessionId: String) {
        db.sessions.removeAll { $0.id == sessionId }
        for idx in db.watchWorkouts.indices where db.watchWorkouts[idx].linkedSessionId == sessionId {
            db.watchWorkouts[idx].linkedSessionId = nil
        }
        saveToDisk()
    }

    // MARK: - HealthKit Sync & Apple Watch Linking

    func syncHealthKit() async {
        guard !isSyncingHealthKit else { return }
        isSyncingHealthKit = true
        defer { isSyncingHealthKit = false }

        do {
            let bundle = try await healthKit.syncRecentData(profileId: activeProfile.id, daysBack: 21)
            let stats = mergeHealthKitBundle(bundle, profileId: activeProfile.id)
            saveToDisk()
            notify("Apple Salud sincronizado: \(stats.workouts) entreno(s)\(stats.autoLinked > 0 ? " (\(stats.autoLinked) vinculado)" : "") · \(stats.days) día(s).")
        } catch {
            notify(error.localizedDescription)
        }
    }

    @discardableResult
    func mergeHealthKitBundle(_ bundle: HealthKitSyncBundle, profileId: String) -> (workouts: Int, days: Int, autoLinked: Int) {
        for incoming in bundle.workouts {
            if let idx = db.watchWorkouts.firstIndex(where: {
                $0.profileId == profileId && $0.healthKitUUID != nil && $0.healthKitUUID == incoming.healthKitUUID
            }) {
                let existingLink = db.watchWorkouts[idx].linkedSessionId
                var updated = incoming
                updated.linkedSessionId = existingLink
                db.watchWorkouts[idx] = updated
            } else {
                db.watchWorkouts.append(incoming)
            }
        }

        for incoming in bundle.dailyEntries {
            if let idx = db.dailyHealth.firstIndex(where: { $0.profileId == profileId && $0.dateKey == incoming.dateKey }) {
                var merged = db.dailyHealth[idx]
                merged.sleepDurationMinutes = incoming.sleepDurationMinutes ?? merged.sleepDurationMinutes
                merged.sleepDeepMinutes = incoming.sleepDeepMinutes ?? merged.sleepDeepMinutes
                merged.sleepRemMinutes = incoming.sleepRemMinutes ?? merged.sleepRemMinutes
                merged.sleepCoreMinutes = incoming.sleepCoreMinutes ?? merged.sleepCoreMinutes
                merged.sleepAwakeMinutes = incoming.sleepAwakeMinutes ?? merged.sleepAwakeMinutes
                merged.restingHeartRate = incoming.restingHeartRate ?? merged.restingHeartRate
                merged.hrvMs = incoming.hrvMs ?? merged.hrvMs
                merged.steps = incoming.steps ?? merged.steps
                merged.activeCalories = incoming.activeCalories ?? merged.activeCalories
                merged.bodyweightKg = incoming.bodyweightKg ?? merged.bodyweightKg
                merged.updatedAt = incoming.updatedAt
                db.dailyHealth[idx] = merged
            } else {
                db.dailyHealth.append(incoming)
            }
        }

        let linked = autoLinkWatchWorkouts(forProfileId: profileId)
        return (bundle.workouts.count, bundle.dailyEntries.count, linked)
    }

    @discardableResult
    func autoLinkWatchWorkouts(forProfileId profileId: String) -> Int {
        let sessions = db.sessions.filter { $0.profileId == profileId }
        var usedSessionIds = Set(
            db.watchWorkouts
                .filter { $0.profileId == profileId }
                .compactMap(\.linkedSessionId)
        )
        var linkedCount = 0

        for idx in db.watchWorkouts.indices where db.watchWorkouts[idx].profileId == profileId {
            if db.watchWorkouts[idx].linkedSessionId != nil { continue }
            let watchDate = db.watchWorkouts[idx].startedAt
            let watchKey = DateKeyFormatter.localDateKey(from: watchDate)

            let best = sessions
                .filter { !usedSessionIds.contains($0.id) }
                .compactMap { s -> (String, TimeInterval)? in
                    let diff = abs(s.startedAt.timeIntervalSince(watchDate))
                    let sameDay = DateKeyFormatter.localDateKey(from: s.startedAt) == watchKey
                    guard diff <= 4 * 3600 || sameDay else { return nil }
                    return (s.id, diff)
                }
                .min { $0.1 < $1.1 }

            if let match = best {
                db.watchWorkouts[idx].linkedSessionId = match.0
                usedSessionIds.insert(match.0)
                linkedCount += 1
            }
        }
        return linkedCount
    }

    func linkWatchWorkout(_ watchId: String, toSession sessionId: String?) {
        guard let idx = db.watchWorkouts.firstIndex(where: { $0.id == watchId && $0.profileId == activeProfile.id }) else { return }
        if let sid = sessionId {
            for otherIdx in db.watchWorkouts.indices where db.watchWorkouts[otherIdx].profileId == activeProfile.id && db.watchWorkouts[otherIdx].linkedSessionId == sid {
                db.watchWorkouts[otherIdx].linkedSessionId = nil
            }
        }
        db.watchWorkouts[idx].linkedSessionId = sessionId
        saveToDisk()
        notify(sessionId != nil ? "Apple Watch vinculado a tu sesión." : "Vínculo eliminado.")
    }

    func deleteWatchWorkout(_ watchId: String) {
        db.watchWorkouts.removeAll { $0.id == watchId }
        saveToDisk()
    }

    func loadDemoWatchData() {
        let now = Date()
        let cal = Calendar.current
        let d0 = DateKeyFormatter.localDateKey(from: now)
        let d1 = DateKeyFormatter.localDateKey(from: cal.date(byAdding: .day, value: -1, to: now) ?? now)
        let d2 = DateKeyFormatter.localDateKey(from: cal.date(byAdding: .day, value: -2, to: now) ?? now)

        let demoBundle = HealthKitSyncBundle(
            workouts: [
                WatchWorkoutRecord(
                    id: "demo-watch-\(d0)",
                    profileId: activeProfile.id,
                    healthKitUUID: "demo-uuid-\(d0)",
                    activityType: "Traditional Strength Training",
                    startedAt: now.addingTimeInterval(-3600),
                    endedAt: now,
                    durationSeconds: 66 * 60,
                    activeCalories: 438,
                    totalCalories: 520,
                    avgHeartRate: 134,
                    maxHeartRate: 168,
                    minHeartRate: 92,
                    distanceKm: nil,
                    sourceName: "Apple Watch (Demo)",
                    linkedSessionId: nil,
                    importedAt: now
                )
            ],
            dailyEntries: [
                DailyHealthRecord(id: "health:\(activeProfile.id):\(d0)", profileId: activeProfile.id, dateKey: d0, sleepDurationMinutes: 452, sleepDeepMinutes: 92, sleepRemMinutes: 108, sleepCoreMinutes: 252, sleepAwakeMinutes: 14, restingHeartRate: 53, hrvMs: 70, steps: 8940, activeCalories: 580, sourceName: "Apple Watch (Demo)", updatedAt: now),
                DailyHealthRecord(id: "health:\(activeProfile.id):\(d1)", profileId: activeProfile.id, dateKey: d1, sleepDurationMinutes: 430, sleepDeepMinutes: 82, sleepRemMinutes: 96, sleepCoreMinutes: 252, sleepAwakeMinutes: 18, restingHeartRate: 55, hrvMs: 65, steps: 9420, activeCalories: 520, sourceName: "Apple Watch (Demo)", updatedAt: now),
                DailyHealthRecord(id: "health:\(activeProfile.id):\(d2)", profileId: activeProfile.id, dateKey: d2, sleepDurationMinutes: 440, sleepDeepMinutes: 86, sleepRemMinutes: 102, sleepCoreMinutes: 252, sleepAwakeMinutes: 15, restingHeartRate: 54, hrvMs: 66, steps: 10120, activeCalories: 610, sourceName: "Apple Watch (Demo)", updatedAt: now),
            ]
        )
        let stats = mergeHealthKitBundle(demoBundle, profileId: activeProfile.id)
        saveToDisk()
        notify("Datos de ejemplo cargados (\(stats.workouts) entreno · \(stats.days) días).")
    }

    // MARK: - Diet PDF & Daily Adherence

    func importDietPDF(from url: URL) {
        do {
            let text = try DietPDFParser.extractText(from: url)
            let plan = DietPDFParser.parse(text: text, profileId: activeProfile.id, fileName: url.lastPathComponent)
            saveDietPlan(plan)
            notify("Dieta \"\(plan.name)\" importada (\(plan.meals.count) comidas · \(plan.targetCalories ?? 0) kcal).")
        } catch {
            notify(error.localizedDescription)
        }
    }

    func saveDietPlan(_ plan: DietPlan) {
        for idx in db.dietPlans.indices where db.dietPlans[idx].profileId == activeProfile.id {
            db.dietPlans[idx].active = false
        }
        db.dietPlans.insert(plan, at: 0)
        healthSection = .diet
        saveToDisk()
    }

    func updateDietPlan(_ plan: DietPlan) {
        if let idx = db.dietPlans.firstIndex(where: { $0.id == plan.id }) {
            var updated = plan
            updated.updatedAt = Date()
            db.dietPlans[idx] = updated
            saveToDisk()
            notify("Metas de dieta actualizadas.")
        }
    }

    func setActiveDietPlan(_ planId: String) {
        for idx in db.dietPlans.indices where db.dietPlans[idx].profileId == activeProfile.id {
            db.dietPlans[idx].active = (db.dietPlans[idx].id == planId)
        }
        saveToDisk()
    }

    func deleteDietPlan(_ planId: String) {
        db.dietPlans.removeAll { $0.id == planId }
        if activeDietPlan == nil, let idx = db.dietPlans.firstIndex(where: { $0.profileId == activeProfile.id }) {
            db.dietPlans[idx].active = true
        }
        saveToDisk()
    }

    private func ensureTodayRecordIndex() -> Int {
        let key = todayDateKey
        if let idx = db.dailyHealth.firstIndex(where: { $0.profileId == activeProfile.id && $0.dateKey == key }) {
            return idx
        }
        let fresh = DailyHealthRecord(
            id: "health:\(activeProfile.id):\(key)",
            profileId: activeProfile.id,
            dateKey: key,
            updatedAt: Date()
        )
        db.dailyHealth.insert(fresh, at: 0)
        return 0
    }

    func toggleMeal(_ mealId: String) {
        let idx = ensureTodayRecordIndex()
        if db.dailyHealth[idx].completedMealIds.contains(mealId) {
            db.dailyHealth[idx].completedMealIds.removeAll { $0 == mealId }
        } else {
            db.dailyHealth[idx].completedMealIds.append(mealId)
        }
        db.dailyHealth[idx].updatedAt = Date()
        saveToDisk()
    }

    func toggleSupplement(_ supp: String) {
        let idx = ensureTodayRecordIndex()
        if db.dailyHealth[idx].completedSupplements.contains(supp) {
            db.dailyHealth[idx].completedSupplements.removeAll { $0 == supp }
        } else {
            db.dailyHealth[idx].completedSupplements.append(supp)
        }
        db.dailyHealth[idx].updatedAt = Date()
        saveToDisk()
    }

    func adjustWater(by delta: Double) {
        let idx = ensureTodayRecordIndex()
        let next = max(0, min(10, ((db.dailyHealth[idx].waterLiters + delta) * 10).rounded() / 10))
        db.dailyHealth[idx].waterLiters = next
        db.dailyHealth[idx].updatedAt = Date()
        saveToDisk()
    }

    func toggleFreeDay() {
        let idx = ensureTodayRecordIndex()
        db.dailyHealth[idx].isFreeDay.toggle()
        db.dailyHealth[idx].updatedAt = Date()
        saveToDisk()
    }

    // MARK: - InBody Scans (Vision OCR / PDF / Manual)

    func saveInBodyScan(_ scan: InBodyScan) {
        if let idx = db.inBodyScans.firstIndex(where: { $0.id == scan.id }) {
            db.inBodyScans[idx] = scan
        } else {
            db.inBodyScans.insert(scan, at: 0)
        }

        // Si es el escaneo más reciente del perfil, sincronizar peso corporal automáticamente
        if let latest = profileInBodyScans.first,
           latest.weightKg > 0,
           let pIdx = db.profiles.firstIndex(where: { $0.id == scan.profileId }) {
            let unit = db.profiles[pIdx].weightUnit
            db.profiles[pIdx].bodyweight = unit == .kg ? latest.weightKg : latest.weightLb
        }

        healthSection = .inBody
        saveToDisk()
        notify(String(format: "InBody guardado (%.1f kg · %.1f%% grasa · %.1f kg MME).", scan.weightKg, scan.bodyFatPercent, scan.skeletalMuscleMassKg))
    }

    func deleteInBodyScan(_ scanId: String) {
        db.inBodyScans.removeAll { $0.id == scanId }
        saveToDisk()
        notify("Medición InBody eliminada.")
    }

    #if canImport(UIKit)
    func scanInBodyFromImageData(_ data: Data) async throws -> InBodyScan {
        let text = try await InBodyParser.extractText(fromImageData: data)
        return InBodyParser.parse(text: text, profileId: activeProfile.id, sourceName: "Foto InBody (Vision OCR)")
    }
    #endif

    func scanInBodyFromPDF(url: URL) throws -> InBodyScan {
        let text = try InBodyParser.extractText(fromPDF: url)
        return InBodyParser.parse(text: text, profileId: activeProfile.id, sourceName: url.lastPathComponent)
    }

    func executeCoachAction(_ action: CoachQuickAction) {
        switch action {
        case .activateDeload:
            sessionDeload = true
            selectedTab = .train
            notify("Modo Deload −10% activado para hoy.")
        case .openDiet:
            selectedTab = .health
            healthSection = .diet
        case .openInBody:
            selectedTab = .health
            healthSection = .inBody
        case .syncHealthKit:
            Task { await syncHealthKit() }
        }
    }

    // MARK: - Persistence & Helpers

    private func syncSelectedDay() {
        if let first = activeRoutine?.days.first {
            if !(activeRoutine?.days.contains { $0.id == selectedDayId } ?? false) {
                selectedDayId = first.id
            }
        } else {
            selectedDayId = ""
        }
    }

    private func saveToDisk() {
        guard let url = storageURL else { return }
        if let encoded = try? JSONEncoder().encode(db) {
            try? encoded.write(to: url, options: .atomic)
        }
    }

    func notify(_ message: String) {
        toastMessage = message
        Task {
            try? await Task.sleep(for: .seconds(3.0))
            if toastMessage == message {
                toastMessage = nil
            }
        }
    }
}
