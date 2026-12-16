import Foundation

enum WeightUnit: String, Codable, CaseIterable, Identifiable {
    case lb
    case kg

    var id: String { rawValue }
    var label: String { rawValue }
}

enum MuscleGroup: String, Codable, CaseIterable, Identifiable {
    case chest
    case back
    case shoulders
    case rearDelts = "rear_delts"
    case biceps
    case triceps
    case forearms
    case quads
    case hamstrings
    case glutes
    case adductors
    case abductors
    case calves
    case abs
    case lowerBack = "lower_back"
    case neck

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .chest: return "Pecho"
        case .back: return "Espalda"
        case .shoulders: return "Hombros"
        case .rearDelts: return "Deltoide post."
        case .biceps: return "Bíceps"
        case .triceps: return "Tríceps"
        case .forearms: return "Antebrazo"
        case .quads: return "Cuádriceps"
        case .hamstrings: return "Femoral"
        case .glutes: return "Glúteo"
        case .adductors: return "Aductores"
        case .abductors: return "Abductores"
        case .calves: return "Gemelos"
        case .abs: return "Abdomen"
        case .lowerBack: return "Espalda baja"
        case .neck: return "Cuello"
        }
    }
}

enum Equipment: String, Codable, CaseIterable, Identifiable {
    case barbell
    case dumbbell
    case cable
    case machine
    case bodyweight
    case smith
    case ezBar = "ez_bar"
    case rings
    case plate

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .barbell: return "Barra"
        case .dumbbell: return "Mancuernas"
        case .cable: return "Poleas / Cable"
        case .machine: return "Máquinas"
        case .bodyweight: return "Peso corporal"
        case .smith: return "Smith"
        case .ezBar: return "Barra Z"
        case .rings: return "Anillas"
        case .plate: return "Discos"
        }
    }
}

struct UserProfile: Identifiable, Codable, Hashable {
    let id: String
    var name: String
    var accentHex: String
    var weightUnit: WeightUnit
    var rpeTolerance: Double
    var bodyweight: Double?
    var createdAt: Date
}

struct Exercise: Identifiable, Codable, Hashable {
    let id: String
    var name: String
    var muscleGroup: MuscleGroup
    var equipment: Equipment
    var defaultIncrementKg: Double
    var defaultIncrementLb: Double
    var isWeightedCalisthenics: Bool = false
    var isCustom: Bool = false
    var notes: String?

    func increment(for unit: WeightUnit) -> Double {
        unit == .kg ? defaultIncrementKg : defaultIncrementLb
    }
}

enum ProgressionKind: String, Codable, CaseIterable {
    case tripleProgression = "triple_progression"
    case doubleProgression = "double_progression"
    case dynamicDouble = "dynamic_double"
    case topSetBackoff = "top_set_backoff"
    case linearPeriodization = "linear_periodization"
    case clusterSet = "cluster_set"
    case timedReps = "timed_reps"
    case beatTheBooks = "beat_the_books"
    case ascendingSets = "ascending_sets"
    case amrapSets = "amrap_sets"
    case amrapTwoThirds = "amrap_two_thirds"
    case myorepMatch = "myorep_match"

    var badge: String {
        switch self {
        case .tripleProgression: return "Triple Progresión"
        case .doubleProgression: return "Double Progression"
        case .dynamicDouble: return "DDP (por serie)"
        case .topSetBackoff: return "Raider 2025"
        case .linearPeriodization: return "Linear Period."
        case .clusterSet: return "Cluster (3–5m)"
        case .timedReps: return "Reto Cronometrado"
        case .beatTheBooks: return "Beat the Books"
        case .ascendingSets: return "Ascendente / Pump"
        case .amrapSets: return "AMRAP"
        case .amrapTwoThirds: return "AMRAP + 2/3"
        case .myorepMatch: return "Myorep Match"
        }
    }
}

struct ProgressionConfig: Codable, Hashable {
    var kind: ProgressionKind
    var minSets: Int
    var maxSets: Int
    var minReps: Int
    var maxReps: Int
    var targetRpe: Double
    var requireCleanReps: Bool = false
    var perSetProgression: Bool = false
    var currentWeek: Int? = nil
    var backoffPercent: Double? = nil
    var targetTimeSeconds: Int? = nil
    var durationMinutes: Int? = nil
}

struct RoutineExercise: Identifiable, Codable, Hashable {
    let id: String
    var exerciseId: String
    var customLabel: String?
    var section: String? = nil
    var order: Int
    var progression: ProgressionConfig
    var weightIncrement: Double?
    var initialWeightKg: Double?
    var initialWeightLb: Double?
    var initialRepsPreset: Int? = nil
    var initialTimeSeconds: Int? = nil
    var restSeconds: Int
    var supersetGroup: String?
    var rehydrateBefore: Bool? = nil
    var alternativeProgression: String? = nil
    var isCircuit: Bool = false
    var trackCircuitTime: Bool = false
    var videoUrl: String?
    var notes: String?
}

struct RoutineDay: Identifiable, Codable, Hashable {
    let id: String
    var name: String
    var order: Int
    var targetMinMinutes: Int?
    var targetMaxMinutes: Int?
    var restDaysAfter: Int?
    var cardioNote: String?
    var exercises: [RoutineExercise]
}

struct Routine: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    var name: String
    var description: String?
    var scheduleNote: String?
    var active: Bool
    var days: [RoutineDay]
    var createdAt: Date
    var updatedAt: Date
}

enum SetType: String, Codable {
    case warmup
    case working
    case topSet = "top_set"
    case backoff
    case cluster
    case timedChallenge = "timed_challenge"
}

enum RepQuality: String, Codable, CaseIterable {
    case clean
    case sloppy

    var label: String {
        self == .clean ? "Limpias" : "Sucias"
    }
}

struct SetLog: Identifiable, Codable, Hashable {
    let id: String
    var routineExerciseId: String
    var exerciseId: String
    var setIndex: Int
    var type: SetType
    var weight: Double
    var bodyweight: Double?
    var addedWeight: Double?
    var reps: Int
    var rpe: Double?
    var repQuality: RepQuality = .clean
    var durationSeconds: Int?
    var completedAt: Date
}

struct WorkoutSession: Identifiable, Codable, Hashable {
    let id: String
    let profileId: String
    var routineId: String
    var routineDayId: String
    var routineDayName: String
    var startedAt: Date
    var completedAt: Date?
    var unit: WeightUnit
    var isDeload: Bool = false
    var elapsedSeconds: Int?
    var notes: String?
    var sets: [SetLog]
}

struct PRRecord: Identifiable, Hashable {
    var id: String { "\(profileId)-\(exerciseId)-\(reps)" }
    let profileId: String
    let exerciseId: String
    let reps: Int
    let weight: Double
    let unit: WeightUnit
    let date: Date
    let estimated1RM: Double
}
