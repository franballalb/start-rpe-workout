import Foundation

enum SleepQuality: String, Codable {
    case poor
    case fair
    case good
    case optimal

    static func classify(minutes: Int?) -> SleepQuality? {
        guard let minutes, minutes > 0 else { return nil }
        if minutes >= 450 { return .optimal }
        if minutes >= 405 { return .good }
        if minutes >= 345 { return .fair }
        return .poor
    }
}

struct WatchWorkoutRecord: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    /// UUID de HKWorkout (para deduplicar cada sincronización de HealthKit).
    var healthKitUUID: String?
    var activityType: String
    var startedAt: Date
    var endedAt: Date?
    var durationSeconds: Int
    var activeCalories: Int?
    var totalCalories: Int?
    var avgHeartRate: Int?
    var maxHeartRate: Int?
    var minHeartRate: Int?
    var distanceKm: Double?
    var sourceName: String
    var linkedSessionId: String?
    var importedAt: Date

    var spanishActivityLabel: String {
        let key = activityType
            .lowercased()
            .replacingOccurrences(of: "hkworkoutactivitytype", with: "")
            .filter { $0.isLetter || $0.isNumber }
        switch key {
        case "traditionalstrengthtraining": return "Entrenamiento de fuerza"
        case "functionalstrengthtraining": return "Fuerza funcional"
        case "highintensityintervaltraining", "hiit": return "HIIT / Intervalos"
        case "coretraining": return "Core / Abdomen"
        case "walking": return "Caminata"
        case "running": return "Carrera"
        case "cycling": return "Ciclismo"
        case "indoorcycling": return "Bici estática"
        case "stairclimbing", "stairs": return "Escaladora"
        case "elliptical": return "Elíptica"
        case "rowing": return "Remo"
        case "swimming": return "Natación"
        case "yoga": return "Yoga / Movilidad"
        case "pilates": return "Pilates"
        case "mixedcardio": return "Cardio mixto"
        default: return activityType
        }
    }
}

struct ExtraFoodEntry: Identifiable, Codable, Hashable {
    let id: String
    var name: String
    var calories: Int
    var proteinGrams: Int
    var carbsGrams: Int
    var fatGrams: Int
    var loggedAt: Date
}

struct DailyHealthRecord: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    /// Fecha local en formato YYYY-MM-DD (clave única por perfil).
    let dateKey: String
    var sleepDurationMinutes: Int?
    var sleepDeepMinutes: Int?
    var sleepRemMinutes: Int?
    var sleepCoreMinutes: Int?
    var sleepAwakeMinutes: Int?
    var restingHeartRate: Int?
    var hrvMs: Int?
    var steps: Int?
    var activeCalories: Int?
    var bodyweightKg: Double?
    // Adherencia diaria de Dieta PDF
    var completedMealIds: [String] = []
    var completedSupplements: [String] = []
    var waterLiters: Double = 0
    var isFreeDay: Bool = false
    var extraFoods: [ExtraFoodEntry]? = nil
    var sourceName: String = "Apple Salud"
    var updatedAt: Date

    var loggedExtraFoods: [ExtraFoodEntry] {
        extraFoods ?? []
    }
}

enum DietGoalType: String, Codable, CaseIterable, Identifiable {
    case fatLoss = "fat_loss"
    case recomp
    case maintenance
    case muscleGain = "muscle_gain"

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .fatLoss: return "Control de grasa / Déficit"
        case .recomp: return "Recomposición corporal"
        case .maintenance: return "Mantenimiento"
        case .muscleGain: return "Volumen / Masa muscular"
        }
    }
}

struct DietEquivalents: Codable, Hashable {
    var vegetables: Int?
    var fruits: Int?
    var cereals: Int?
    var protein: Int?
    var fats: Int?

    var chips: [String] {
        var result: [String] = []
        if let v = vegetables, v > 0 { result.append("\(v)V") }
        if let f = fruits, f > 0 { result.append("\(f)F") }
        if let c = cereals, c > 0 { result.append("\(c)C") }
        if let p = protein, p > 0 { result.append("\(p)P") }
        if let g = fats, g > 0 { result.append("\(g)G") }
        return result
    }
}

struct DietMeal: Identifiable, Codable, Hashable {
    let id: String
    var order: Int
    var name: String
    var timeWindow: String?
    var equivalents: DietEquivalents?
    var items: [String]
}

struct AnthropometrySnapshot: Codable, Hashable {
    var date: String?
    var waistCm: Double?
    var quadCm: Double?
    var hipCm: Double?
    var weightKg: Double?
    var skinfoldsMm: [String: Double]?
}

struct DietPlan: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    var name: String
    var fileName: String?
    var nutritionist: String?
    var planDate: String?
    var durationWeeks: Int?
    var goalType: DietGoalType
    var goalLabel: String
    var targetCalories: Int?
    var proteinGrams: Int?
    var carbsGrams: Int?
    var fatGrams: Int?
    var macrosEstimatedFromEquivalents: Bool = false
    var waterTargetLiters: Double = 2.5
    var meals: [DietMeal]
    var supplements: [String]
    var freeFoods: [String] = []
    var guidelines: [String] = []
    var labStudiesNote: String?
    var anthropometry: AnthropometrySnapshot?
    var active: Bool
    var createdAt: Date
    var updatedAt: Date
}

struct InBodySegmental: Codable, Hashable {
    var leftArmKg: Double?
    var rightArmKg: Double?
    var trunkKg: Double?
    var leftLegKg: Double?
    var rightLegKg: Double?
    var leftArmPct: Double?
    var rightArmPct: Double?
    var trunkPct: Double?
    var leftLegPct: Double?
    var rightLegPct: Double?

    var armSymmetryPct: Double? {
        guard let l = leftArmKg, let r = rightArmKg, max(l, r) > 0 else { return nil }
        return (min(l, r) / max(l, r)) * 100.0
    }

    var legSymmetryPct: Double? {
        guard let l = leftLegKg, let r = rightLegKg, max(l, r) > 0 else { return nil }
        return (min(l, r) / max(l, r)) * 100.0
    }
}

struct InBodyScan: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    var measuredAt: Date
    /// Fecha local YYYY-MM-DD para ordenar y deduplicar mediciones.
    var dateKey: String
    var inBodyScore: Int?
    var weightKg: Double
    var skeletalMuscleMassKg: Double
    var bodyFatMassKg: Double
    var bodyFatPercent: Double
    var bmi: Double?
    var bmrKcal: Int?
    var visceralFatLevel: Int?
    var waistHipRatio: Double?
    var obesityDegreePct: Int?
    var totalBodyWaterL: Double?
    var proteinKg: Double?
    var mineralsKg: Double?
    var idealWeightKg: Double?
    var weightControlKg: Double?
    var fatControlKg: Double?
    var muscleControlKg: Double?
    var segmentalLean: InBodySegmental?
    var segmentalFat: InBodySegmental?
    var sourceName: String = "InBody"
    var notes: String?

    var leanBodyMassKg: Double {
        max(0, ((weightKg - bodyFatMassKg) * 10).rounded() / 10)
    }

    var weightLb: Double {
        ((weightKg * 2.20462) * 10).rounded() / 10
    }
}

enum CardioActivityKind: String, Codable, CaseIterable, Identifiable {
    case zone2Walk = "zone2_walk"
    case running
    case stairs
    case cycling
    case elliptical
    case hiit
    case rowing
    case swimming
    case custom

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .zone2Walk: return "Caminata Zona 2"
        case .running: return "Carrera / Trote"
        case .stairs: return "Escaladora"
        case .cycling: return "Bici / Ciclismo"
        case .elliptical: return "Elíptica"
        case .hiit: return "HIIT / Intervalos"
        case .rowing: return "Remo"
        case .swimming: return "Natación"
        case .custom: return "Cardio libre"
        }
    }

    var systemImage: String {
        switch self {
        case .zone2Walk: return "figure.walk"
        case .running: return "figure.run"
        case .stairs: return "figure.stair.stepper"
        case .cycling: return "figure.indoor.cycle"
        case .elliptical: return "figure.elliptical"
        case .hiit: return "flame.fill"
        case .rowing: return "figure.rower"
        case .swimming: return "figure.pool.swim"
        case .custom: return "heart.fill"
        }
    }

    static func infer(fromWatchActivity raw: String) -> CardioActivityKind {
        let key = raw.lowercased()
        if key.contains("walk") || key.contains("camin") { return .zone2Walk }
        if key.contains("run") || key.contains("carr") { return .running }
        if key.contains("stair") || key.contains("escal") { return .stairs }
        if key.contains("cycl") || key.contains("bici") { return .cycling }
        if key.contains("ellip") || key.contains("elip") { return .elliptical }
        if key.contains("hiit") || key.contains("interval") { return .hiit }
        if key.contains("row") || key.contains("remo") { return .rowing }
        if key.contains("swim") || key.contains("nata") { return .swimming }
        return .custom
    }
}

struct CardioRoutine: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    var name: String
    var activity: CardioActivityKind
    var targetMinutes: Int
    var targetHrMin: Int?
    var targetHrMax: Int?
    var intensityNote: String?
    var notes: String?
    var createdAt: Date

    var targetHrLabel: String? {
        if let lo = targetHrMin, let hi = targetHrMax {
            return "\(lo)–\(hi) bpm"
        }
        return nil
    }
}

struct CardioSession: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    var cardioRoutineId: String?
    var title: String
    var activity: CardioActivityKind
    var startedAt: Date
    var durationMinutes: Int
    var calories: Int?
    var avgHeartRate: Int?
    var maxHeartRate: Int?
    var distanceKm: Double?
    var rpe: Double?
    var notes: String?
    var linkedWatchWorkoutId: String?

    var isZone2: Bool {
        guard let hr = avgHeartRate else { return false }
        return hr >= 110 && hr <= 142
    }
}

enum SuggestionCategory: String, Codable, CaseIterable, Identifiable {
    case bug = "Bug"
    case improvement = "Mejora"
    case routine = "Rutina"

    var id: String { rawValue }
}

struct AppSuggestion: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    var category: SuggestionCategory
    var text: String
    var contextLabel: String?
    var resolved: Bool = false
    var createdAt: Date
}

struct AppDatabase: Codable {
    var schemaVersion: Int = 6
    var activeProfileId: String
    var profiles: [UserProfile]
    var exercises: [Exercise]
    var routines: [Routine]
    var sessions: [WorkoutSession]
    var watchWorkouts: [WatchWorkoutRecord]
    var dailyHealth: [DailyHealthRecord]
    var dietPlans: [DietPlan]
    var inBodyScans: [InBodyScan] = []
    var cardioRoutines: [CardioRoutine] = []
    var cardioSessions: [CardioSession] = []
    var suggestions: [AppSuggestion] = []

    enum CodingKeys: String, CodingKey {
        case schemaVersion
        case activeProfileId
        case profiles
        case exercises
        case routines
        case sessions
        case watchWorkouts
        case dailyHealth
        case dietPlans
        case inBodyScans
        case cardioRoutines
        case cardioSessions
        case suggestions
    }

    init(
        schemaVersion: Int = 6,
        activeProfileId: String,
        profiles: [UserProfile],
        exercises: [Exercise],
        routines: [Routine],
        sessions: [WorkoutSession],
        watchWorkouts: [WatchWorkoutRecord],
        dailyHealth: [DailyHealthRecord],
        dietPlans: [DietPlan],
        inBodyScans: [InBodyScan] = [],
        cardioRoutines: [CardioRoutine] = [],
        cardioSessions: [CardioSession] = [],
        suggestions: [AppSuggestion] = []
    ) {
        self.schemaVersion = schemaVersion
        self.activeProfileId = activeProfileId
        self.profiles = profiles
        self.exercises = exercises
        self.routines = routines
        self.sessions = sessions
        self.watchWorkouts = watchWorkouts
        self.dailyHealth = dailyHealth
        self.dietPlans = dietPlans
        self.inBodyScans = inBodyScans
        self.cardioRoutines = cardioRoutines
        self.cardioSessions = cardioSessions
        self.suggestions = suggestions
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        schemaVersion = try c.decodeIfPresent(Int.self, forKey: .schemaVersion) ?? 1
        activeProfileId = try c.decode(String.self, forKey: .activeProfileId)
        profiles = try c.decode([UserProfile].self, forKey: .profiles)
        exercises = try c.decode([Exercise].self, forKey: .exercises)
        routines = try c.decode([Routine].self, forKey: .routines)
        sessions = try c.decode([WorkoutSession].self, forKey: .sessions)
        watchWorkouts = try c.decodeIfPresent([WatchWorkoutRecord].self, forKey: .watchWorkouts) ?? []
        dailyHealth = try c.decodeIfPresent([DailyHealthRecord].self, forKey: .dailyHealth) ?? []
        dietPlans = try c.decodeIfPresent([DietPlan].self, forKey: .dietPlans) ?? []
        inBodyScans = try c.decodeIfPresent([InBodyScan].self, forKey: .inBodyScans) ?? []
        cardioRoutines = try c.decodeIfPresent([CardioRoutine].self, forKey: .cardioRoutines) ?? []
        cardioSessions = try c.decodeIfPresent([CardioSession].self, forKey: .cardioSessions) ?? []
        suggestions = try c.decodeIfPresent([AppSuggestion].self, forKey: .suggestions) ?? []
    }
}

enum DateKeyFormatter {
    static func localDateKey(from date: Date = Date()) -> String {
        let cal = Calendar.current
        let comps = cal.dateComponents([.year, .month, .day], from: date)
        let y = comps.year ?? 2026
        let m = comps.month ?? 1
        let d = comps.day ?? 1
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    static func formatMinutes(_ minutes: Int?) -> String {
        guard let minutes, minutes > 0 else { return "—" }
        let h = minutes / 60
        let m = minutes % 60
        if h == 0 { return "\(m)m" }
        return m == 0 ? "\(h)h" : String(format: "%dh %02dm", h, m)
    }

    static func shortDate(_ date: Date) -> String {
        let df = DateFormatter()
        df.locale = Locale(identifier: "es_MX")
        df.dateFormat = "d MMM yyyy"
        return df.string(from: date)
    }

    static func shortTime(_ date: Date) -> String {
        let df = DateFormatter()
        df.locale = Locale(identifier: "es_MX")
        df.dateFormat = "HH:mm"
        return df.string(from: date)
    }
}
