import Observation
import SwiftUI

enum AppAppearanceMode: String, CaseIterable, Identifiable {
    case dark = "Oscuro"
    case light = "Claro"

    var id: String { rawValue }

    var colorScheme: ColorScheme {
        self == .dark ? .dark : .light
    }
}

enum AppAccentPreset: String, CaseIterable, Identifiable {
    case green = "Verde"
    case violet = "Violeta"
    case blue = "Azul"
    case coral = "Coral"
    case pink = "Rosa"
    case gold = "Dorado"

    var id: String { rawValue }

    var hex: UInt32 {
        switch self {
        case .green: return 0x28CD4F
        case .violet: return 0x7160D1
        case .blue: return 0x3B82F6
        case .coral: return 0xF97316
        case .pink: return 0xEC4899
        case .gold: return 0xEAB308
        }
    }

    var color: Color { Color(hex: hex) }

    var prefersDarkTextOnAccent: Bool {
        switch self {
        case .green, .gold: return true
        case .violet, .blue, .coral, .pink: return false
        }
    }
}

@Observable
final class ThemeManager {
    static let shared = ThemeManager()

    private let modeKey = "start_rpe_appearance_mode"
    private let accentKey = "start_rpe_accent_preset"

    var appearanceMode: AppAppearanceMode {
        didSet {
            UserDefaults.standard.set(appearanceMode.rawValue, forKey: modeKey)
            revision += 1
        }
    }

    var accentPreset: AppAccentPreset {
        didSet {
            UserDefaults.standard.set(accentPreset.rawValue, forKey: accentKey)
            revision += 1
        }
    }

    var revision: Int = 0

    var isLight: Bool { appearanceMode == .light }

    private init() {
        if let raw = UserDefaults.standard.string(forKey: modeKey),
           let parsed = AppAppearanceMode(rawValue: raw) {
            self.appearanceMode = parsed
        } else {
            self.appearanceMode = .dark
        }
        if let raw = UserDefaults.standard.string(forKey: accentKey),
           let parsed = AppAccentPreset(rawValue: raw) {
            self.accentPreset = parsed
        } else {
            self.accentPreset = .green
        }
    }
}

enum AppTheme {
    private static var isLight: Bool { ThemeManager.shared.isLight }

    static var bgPage: Color { isLight ? Color(hex: 0xECEEF2) : Color(hex: 0x000000) }
    static var bgScreen: Color { isLight ? Color(hex: 0xF4F5F7) : Color(hex: 0x101010) }
    static var bgCard: Color { isLight ? Color(hex: 0xFFFFFF) : Color(hex: 0x151515) }
    static var bgChip: Color { isLight ? Color(hex: 0xEFEFF4) : Color(hex: 0x1E1E1E) }
    static var bgSurface: Color { isLight ? Color(hex: 0xE5E7EB) : Color(hex: 0x222222) }
    static var bgRow: Color { isLight ? Color(hex: 0xF3F4F6) : Color(hex: 0x2A2A2A) }
    static var bgForest: Color {
        isLight ? accentGreen.opacity(0.16) : accentGreen.opacity(0.20)
    }
    static var bgProg: Color {
        isLight ? accentGreen.opacity(0.12) : Color(hex: 0x26342D)
    }
    static var bgHist: Color {
        isLight ? accentGreen.opacity(0.10) : Color(hex: 0x111B15)
    }
    static var rule: Color { isLight ? Color(hex: 0xDDE1E7) : Color(hex: 0x333333) }
    static var ruleStrong: Color { isLight ? Color(hex: 0xC5CBD3) : Color(hex: 0x444444) }
    static var inkPrimary: Color { isLight ? Color(hex: 0x111315) : Color.white }
    static var inkSecondary: Color { isLight ? Color(hex: 0x5C636E) : Color(hex: 0x888888) }
    static var inkRow: Color { isLight ? Color(hex: 0x2B3038) : Color(hex: 0xBBBBBB) }
    static var inkOnAccent: Color {
        ThemeManager.shared.accentPreset.prefersDarkTextOnAccent ? Color.black : Color.white
    }

    static var accentGreen: Color { ThemeManager.shared.accentPreset.color }
    static let accentViolet = Color(hex: 0x7160D1)
    static let accentVioletLight = Color(hex: 0x8272D8)
    static let accentAmber = Color(hex: 0xF59E0B)
    static let accentRed = Color(hex: 0xEF4444)
}

extension Color {
    init(hex: UInt32, alpha: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }
}

struct BevelRingView: View {
    let pct: Int?
    let color: Color
    let title: String
    let subtitle: String
    var size: CGFloat = 88
    var lineWidth: CGFloat = 7

    private var progress: Double {
        guard let pct else { return 0 }
        return max(0, min(1, Double(pct) / 100.0))
    }

    var body: some View {
        VStack(spacing: 6) {
            ZStack {
                Circle()
                    .stroke(AppTheme.bgSurface, lineWidth: lineWidth)
                Circle()
                    .trim(from: 0, to: progress)
                    .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(.easeOut(duration: 0.45), value: progress)
                Text(pct.map { "\($0)%" } ?? "—")
                    .font(.system(size: size * 0.21, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(AppTheme.inkPrimary)
            }
            .frame(width: size, height: size)

            if !title.isEmpty {
                Text(title)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(AppTheme.inkPrimary)
            }
            if !subtitle.isEmpty {
                Text(subtitle)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.inkSecondary)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity)
    }
}

struct DarkCardModifier: ViewModifier {
    var cornerRadius: CGFloat = 22
    func body(content: Content) -> some View {
        content
            .padding(14)
            .background(AppTheme.bgCard)
            .clipShape(RoundedRectangle(cornerRadius: cornerRadius, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                    .stroke(AppTheme.rule, lineWidth: 1)
            )
    }
}

extension View {
    func darkCard(radius: CGFloat = 22) -> some View {
        modifier(DarkCardModifier(cornerRadius: radius))
    }
}
