import SwiftUI

enum AppTheme {
    static let bgPage = Color(hex: 0x000000)
    static let bgScreen = Color(hex: 0x101010)
    static let bgCard = Color(hex: 0x151515)
    static let bgChip = Color(hex: 0x1E1E1E)
    static let bgSurface = Color(hex: 0x222222)
    static let bgRow = Color(hex: 0x2A2A2A)
    static let bgForest = Color(hex: 0x253129)
    static let bgProg = Color(hex: 0x26342D)
    static let bgHist = Color(hex: 0x111B15)
    static let rule = Color(hex: 0x333333)
    static let ruleStrong = Color(hex: 0x444444)
    static let inkPrimary = Color.white
    static let inkSecondary = Color(hex: 0x888888)
    static let inkRow = Color(hex: 0xBBBBBB)
    static let accentGreen = Color(hex: 0x28CD4F)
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
