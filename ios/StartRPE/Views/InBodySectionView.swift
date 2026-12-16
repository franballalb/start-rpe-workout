import Charts
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

struct InBodySectionView: View {
    @Bindable var store: AppStore

    @State private var selectedPhotoItem: PhotosPickerItem?
    @State private var isScanning = false
    @State private var showPdfImporter = false
    @State private var draftScan: InBodyScan?
    @State private var draftBanner: String?
    @State private var selectedMetric: ChartMetric = .bodyFatPct
    @State private var showSegmentalFat = false

    enum ChartMetric: String, CaseIterable, Identifiable {
        case bodyFatPct = "% Grasa"
        case muscleKg = "Músculo"
        case weightKg = "Peso"
        case score = "Score"

        var id: String { rawValue }

        var unit: String {
            switch self {
            case .bodyFatPct: return "%"
            case .muscleKg, .weightKg: return "kg"
            case .score: return "pts"
            }
        }

        var tint: Color {
            switch self {
            case .bodyFatPct: return AppTheme.accentGreen
            case .muscleKg: return AppTheme.accentVioletLight
            case .weightKg: return AppTheme.inkPrimary
            case .score: return AppTheme.accentAmber
            }
        }

        func value(for scan: InBodyScan) -> Double? {
            switch self {
            case .bodyFatPct: return scan.bodyFatPercent
            case .muscleKg: return scan.skeletalMuscleMassKg
            case .weightKg: return scan.weightKg
            case .score: return scan.inBodyScore.map(Double.init)
            }
        }
    }

    var body: some View {
        let scans = store.profileInBodyScans
        let latest = scans.first
        let previous = scans.dropFirst().first

        return VStack(spacing: 14) {
            // 1. Escáner rápido (Foto OCR / PDF / Manual)
            scannerBarCard

            if let latest {
                // 2. Hero Card con KPIs y deltas vs medición anterior
                heroCard(latest: latest, previous: previous)

                // 3. Gráfica nativa SwiftUI Charts
                evolutionChartCard(scans: Array(scans.reversed()))

                // 4. Análisis Segmental (Masa Magra & Grasa)
                if latest.segmentalLean != nil || latest.segmentalFat != nil {
                    segmentalCard(scan: latest)
                }

                // 5. Historial de mediciones
                historyCard(scans: scans)
            } else {
                emptyStateCard
            }
        }
        .onChange(of: selectedPhotoItem) { _, newItem in
            guard let newItem else { return }
            Task { await handlePickedPhoto(newItem) }
        }
        .fileImporter(
            isPresented: $showPdfImporter,
            allowedContentTypes: [.pdf],
            allowsMultipleSelection: false
        ) { result in
            if case .success(let urls) = result, let url = urls.first {
                handlePickedPDF(url)
            }
        }
        .sheet(item: $draftScan) { scan in
            InBodyEditorSheet(scan: scan, bannerMessage: draftBanner) { saved in
                store.saveInBodyScan(saved)
            }
        }
    }

    // MARK: - 1. Scanner Bar

    private var scannerBarCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Composición Corporal InBody")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)
                    Text("Sube foto o PDF de tu hoja LookinBody · Apple Vision OCR local")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.inkSecondary)
                }
                Spacer()
                if isScanning {
                    ProgressView()
                        .tint(AppTheme.accentGreen)
                }
            }

            HStack(spacing: 8) {
                PhotosPicker(selection: $selectedPhotoItem, matching: .images) {
                    HStack(spacing: 6) {
                        Image(systemName: "doc.viewfinder")
                        Text("Escanear foto")
                    }
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.black)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(AppTheme.accentGreen)
                    .clipShape(Capsule())
                }
                .disabled(isScanning)

                Button {
                    showPdfImporter = true
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "doc.text")
                        Text("PDF")
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.inkPrimary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(AppTheme.bgChip)
                    .clipShape(Capsule())
                    .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
                }
                .disabled(isScanning)

                Button {
                    draftBanner = nil
                    draftScan = makeBlankScan()
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "plus")
                        Text("Manual")
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.accentVioletLight)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(AppTheme.bgChip)
                    .clipShape(Capsule())
                    .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
                }
            }
        }
        .darkCard(radius: 20)
    }

    // MARK: - 2. Hero Summary Card

    private func heroCard(latest: InBodyScan, previous: InBodyScan?) -> some View {
        let scoreDelta = previous?.inBodyScore.flatMap { prev in latest.inBodyScore.map { $0 - prev } }
        let weightDelta = previous.map { latest.weightKg - $0.weightKg }
        let muscleDelta = previous.map { latest.skeletalMuscleMassKg - $0.skeletalMuscleMassKg }
        let fatPctDelta = previous.map { latest.bodyFatPercent - $0.bodyFatPercent }
        let fatKgDelta = previous.map { latest.bodyFatMassKg - $0.bodyFatMassKg }
        let visceralDelta = previous?.visceralFatLevel.flatMap { prev in latest.visceralFatLevel.map { $0 - prev } }

        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(DateKeyFormatter.shortDate(latest.measuredAt).uppercased())
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(AppTheme.accentGreen)
                    Text(latest.sourceName)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)
                    if let prev = previous {
                        Text("Comparado vs. \(DateKeyFormatter.shortDate(prev.measuredAt))")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                }
                Spacer()
                if let score = latest.inBodyScore {
                    VStack(alignment: .trailing, spacing: 2) {
                        HStack(alignment: .firstTextBaseline, spacing: 2) {
                            Text("\(score)")
                                .font(.title2.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(AppTheme.inkPrimary)
                            Text("/100")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                        if let d = scoreDelta, d != 0 {
                            deltaPill(
                                text: String(format: "%+d pts", d),
                                positiveIsGood: true,
                                value: Double(d)
                            )
                        } else {
                            Text("InBody Score")
                                .font(.system(size: 9, weight: .medium))
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                    }
                }
            }

            // 2x2 Primary KPI Grid
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                kpiTile(
                    label: "PESO",
                    value: String(format: "%.1f kg", latest.weightKg),
                    sub: String(format: "%.1f lb", latest.weightLb),
                    delta: weightDelta,
                    deltaUnit: "kg",
                    positiveIsGood: false
                )
                kpiTile(
                    label: "MÚSCULO (MME)",
                    value: String(format: "%.1f kg", latest.skeletalMuscleMassKg),
                    sub: String(format: "Magra %.1f kg", latest.leanBodyMassKg),
                    delta: muscleDelta,
                    deltaUnit: "kg",
                    positiveIsGood: true
                )
                kpiTile(
                    label: "% GRASA (PGC)",
                    value: String(format: "%.1f%%", latest.bodyFatPercent),
                    sub: latest.bodyFatPercent <= 15 ? "Atlético" : (latest.bodyFatPercent <= 20 ? "Normal" : "Por ajustar"),
                    delta: fatPctDelta,
                    deltaUnit: "%",
                    positiveIsGood: false
                )
                kpiTile(
                    label: "MASA GRASA",
                    value: String(format: "%.1f kg", latest.bodyFatMassKg),
                    sub: latest.fatControlKg.map { String(format: "Control %+.1f kg", $0) } ?? "Objetivo ideal",
                    delta: fatKgDelta,
                    deltaUnit: "kg",
                    positiveIsGood: false
                )
            }

            // Secondary Clinical Strip (BMR, Visceral, IMC, WHR)
            HStack(spacing: 8) {
                miniMetric(title: "BMR", value: latest.bmrKcal.map { "\($0) kcal" } ?? "—")
                miniMetric(
                    title: "VISCERAL",
                    value: latest.visceralFatLevel.map {
                        if let d = visceralDelta, d != 0 {
                            return "\($0) (\(d > 0 ? "+" : "")\(d))"
                        }
                        return "\($0)"
                    } ?? "—"
                )
                miniMetric(title: "IMC", value: latest.bmi.map { String(format: "%.1f", $0) } ?? "—")
                miniMetric(title: "CINT/CAD", value: latest.waistHipRatio.map { String(format: "%.2f", $0) } ?? "—")
            }

            // Composition Footer (Agua, Proteínas, Minerales)
            if latest.totalBodyWaterL != nil || latest.proteinKg != nil || latest.mineralsKg != nil {
                HStack(spacing: 12) {
                    if let water = latest.totalBodyWaterL {
                        Label(String(format: "Agua %.1f L", water), systemImage: "drop.fill")
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                    if let prot = latest.proteinKg {
                        Text(String(format: "Prot %.1f kg", prot))
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                    if let min = latest.mineralsKg {
                        Text(String(format: "Min %.2f kg", min))
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                }
                .font(.caption2)
            }
        }
        .darkCard(radius: 22)
    }

    // MARK: - 3. SwiftUI Charts Evolution

    private func evolutionChartCard(scans: [InBodyScan]) -> some View {
        let points: [(scan: InBodyScan, val: Double)] = scans.compactMap { scan in
            guard let v = selectedMetric.value(for: scan) else { return nil }
            return (scan, v)
        }
        let values = points.map(\.val)
        let minVal = (values.min() ?? 0)
        let maxVal = (values.max() ?? 100)
        let pad = max(1.0, (maxVal - minVal) * 0.35)
        let yLow = max(0, (minVal - pad).rounded(.down))
        let yHigh = (maxVal + pad).rounded(.up)

        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Evolución")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(AppTheme.inkPrimary)
                Spacer()
                Text("\(points.count) medición(es)")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.inkSecondary)
            }

            Picker("Métrica", selection: $selectedMetric) {
                ForEach(ChartMetric.allCases) { metric in
                    Text(metric.rawValue).tag(metric)
                }
            }
            .pickerStyle(.segmented)

            if !points.isEmpty {
                Chart {
                    ForEach(points, id: \.scan.id) { item in
                        let label = shortMonthDay(item.scan.measuredAt)
                        AreaMark(
                            x: .value("Fecha", label),
                            yStart: .value("Base", yLow),
                            yEnd: .value(selectedMetric.rawValue, item.val)
                        )
                        .foregroundStyle(
                            LinearGradient(
                                colors: [selectedMetric.tint.opacity(0.28), selectedMetric.tint.opacity(0.02)],
                                startPoint: .top,
                                endPoint: .bottom
                            )
                        )
                        .interpolationMethod(.catmullRom)

                        LineMark(
                            x: .value("Fecha", label),
                            y: .value(selectedMetric.rawValue, item.val)
                        )
                        .foregroundStyle(selectedMetric.tint)
                        .lineStyle(StrokeStyle(lineWidth: 2.5))
                        .interpolationMethod(.catmullRom)

                        PointMark(
                            x: .value("Fecha", label),
                            y: .value(selectedMetric.rawValue, item.val)
                        )
                        .foregroundStyle(selectedMetric.tint)
                        .symbolSize(55)
                        .annotation(position: .top, spacing: 4) {
                            Text(selectedMetric == .score
                                 ? "\(Int(item.val))"
                                 : String(format: "%.1f", item.val))
                                .font(.system(size: 10, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(AppTheme.inkPrimary)
                        }
                    }
                }
                .chartYScale(domain: yLow...yHigh)
                .chartYAxis {
                    AxisMarks(position: .leading) { _ in
                        AxisGridLine(stroke: StrokeStyle(lineWidth: 0.5, dash: [3]))
                            .foregroundStyle(AppTheme.rule)
                        AxisValueLabel()
                            .font(.system(size: 10))
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                }
                .chartXAxis {
                    AxisMarks { _ in
                        AxisValueLabel()
                            .font(.system(size: 10, weight: .semibold))
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                }
                .frame(height: 185)
            }
        }
        .darkCard(radius: 22)
    }

    // MARK: - 4. Segmental Balance Card

    private func segmentalCard(scan: InBodyScan) -> some View {
        let seg = showSegmentalFat ? scan.segmentalFat : scan.segmentalLean
        let accent = showSegmentalFat ? AppTheme.accentAmber : AppTheme.accentGreen

        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Análisis Segmental")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(AppTheme.inkPrimary)
                Spacer()
                Picker("Tipo", selection: $showSegmentalFat) {
                    Text("Magra").tag(false)
                    Text("Grasa").tag(true)
                }
                .pickerStyle(.segmented)
                .frame(width: 150)
            }

            if let seg {
                VStack(spacing: 8) {
                    segmentalPairRow(
                        title: "Brazos",
                        leftKg: seg.leftArmKg,
                        leftPct: seg.leftArmPct,
                        rightKg: seg.rightArmKg,
                        rightPct: seg.rightArmPct,
                        symmetryPct: seg.armSymmetryPct,
                        accent: accent
                    )
                    if let trunkKg = seg.trunkKg {
                        HStack {
                            Text("Tronco")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Spacer()
                            Text(String(format: "%.1f kg", trunkKg))
                                .font(.caption.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(AppTheme.inkPrimary)
                            if let pct = seg.trunkPct {
                                Text(String(format: "(%.1f%%)", pct))
                                    .font(.caption2)
                                    .foregroundStyle(showSegmentalFat && pct > 130 ? AppTheme.accentAmber : accent)
                            }
                        }
                        .padding(10)
                        .background(AppTheme.bgChip)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    segmentalPairRow(
                        title: "Piernas",
                        leftKg: seg.leftLegKg,
                        leftPct: seg.leftLegPct,
                        rightKg: seg.rightLegKg,
                        rightPct: seg.rightLegPct,
                        symmetryPct: seg.legSymmetryPct,
                        accent: accent
                    )
                }
            } else {
                Text("Sin datos segmentales registrados en esta medición.")
                    .font(.caption)
                    .foregroundStyle(AppTheme.inkSecondary)
            }
        }
        .darkCard(radius: 20)
    }

    private func segmentalPairRow(
        title: String,
        leftKg: Double?,
        leftPct: Double?,
        rightKg: Double?,
        rightPct: Double?,
        symmetryPct: Double?,
        accent: Color
    ) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(title)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.inkPrimary)
                Spacer()
                if let sym = symmetryPct {
                    Text(String(format: "Simetría %.0f%%", sym))
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(sym >= 97 ? AppTheme.accentGreen : AppTheme.accentAmber)
                }
            }
            HStack(spacing: 8) {
                segmentalSidePill(side: "Izq", kg: leftKg, pct: leftPct, accent: accent)
                segmentalSidePill(side: "Der", kg: rightKg, pct: rightPct, accent: accent)
            }
        }
        .padding(10)
        .background(AppTheme.bgChip)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func segmentalSidePill(side: String, kg: Double?, pct: Double?, accent: Color) -> some View {
        HStack {
            Text(side)
                .font(.caption2)
                .foregroundStyle(AppTheme.inkSecondary)
            Spacer()
            if let kg {
                Text(String(format: "%.2f kg", kg))
                    .font(.caption.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(AppTheme.inkPrimary)
            }
            if let pct {
                Text(String(format: "%.0f%%", pct))
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(accent)
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .background(AppTheme.bgSurface)
        .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
    }

    // MARK: - 5. History List

    private func historyCard(scans: [InBodyScan]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Historial InBody (\(scans.count))")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(AppTheme.inkPrimary)

            ForEach(scans) { scan in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(DateKeyFormatter.shortDate(scan.measuredAt))
                                .font(.caption.weight(.bold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Text(scan.sourceName)
                                .font(.caption2)
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                        Spacer()
                        if let score = scan.inBodyScore {
                            Text("\(score)/100")
                                .font(.caption.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(AppTheme.accentGreen)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(AppTheme.bgHist)
                                .clipShape(Capsule())
                        }
                        Button {
                            draftBanner = nil
                            draftScan = scan
                        } label: {
                            Image(systemName: "pencil")
                                .font(.caption)
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                        Button(role: .destructive) {
                            store.deleteInBodyScan(scan.id)
                        } label: {
                            Image(systemName: "trash")
                                .font(.caption)
                                .foregroundStyle(AppTheme.accentRed.opacity(0.8))
                        }
                    }

                    HStack(spacing: 12) {
                        Text(String(format: "Peso %.1f kg", scan.weightKg))
                        Text(String(format: "MME %.1f kg", scan.skeletalMuscleMassKg))
                        Text(String(format: "Grasa %.1f%%", scan.bodyFatPercent))
                        if let v = scan.visceralFatLevel {
                            Text("Visc \(v)")
                        }
                    }
                    .font(.caption2)
                    .monospacedDigit()
                    .foregroundStyle(AppTheme.inkSecondary)

                    if let notes = scan.notes, !notes.isEmpty {
                        Text(notes)
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary.opacity(0.85))
                    }
                }
                .padding(11)
                .background(AppTheme.bgChip)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.rule, lineWidth: 1))
            }
        }
        .darkCard(radius: 20)
    }

    // MARK: - Empty State

    private var emptyStateCard: some View {
        VStack(spacing: 10) {
            Image(systemName: "figure.stand")
                .font(.largeTitle)
                .foregroundStyle(AppTheme.accentVioletLight)
            Text("Sin escaneos InBody en \(store.activeProfile.name)")
                .font(.subheadline.weight(.bold))
                .foregroundStyle(AppTheme.inkPrimary)
            Text("Toma o elige una foto de tu hoja InBody para extraer peso, músculo esquelético, % grasa, visceral y BMR automáticamente con Apple Vision.")
                .font(.caption)
                .foregroundStyle(AppTheme.inkSecondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
        .darkCard(radius: 22)
    }

    // MARK: - Small UI Helpers

    private func kpiTile(
        label: String,
        value: String,
        sub: String,
        delta: Double?,
        deltaUnit: String,
        positiveIsGood: Bool
    ) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(label)
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(AppTheme.inkSecondary)
                Spacer()
                if let d = delta, abs(d) >= 0.05 {
                    deltaPill(
                        text: String(format: "%+.1f%@", d, deltaUnit == "%" ? "%" : " \(deltaUnit)"),
                        positiveIsGood: positiveIsGood,
                        value: d
                    )
                }
            }
            Text(value)
                .font(.title3.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(AppTheme.inkPrimary)
            Text(sub)
                .font(.caption2)
                .foregroundStyle(AppTheme.inkSecondary)
                .lineLimit(1)
        }
        .padding(11)
        .background(AppTheme.bgChip)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
    }

    private func deltaPill(text: String, positiveIsGood: Bool, value: Double) -> some View {
        let isGood = positiveIsGood ? value > 0 : value < 0
        let fg = isGood ? AppTheme.accentGreen : AppTheme.accentAmber
        let bg = isGood ? AppTheme.bgHist : AppTheme.accentAmber.opacity(0.16)
        return Text(text)
            .font(.system(size: 9, weight: .bold))
            .monospacedDigit()
            .foregroundStyle(fg)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(bg)
            .clipShape(Capsule())
    }

    private func miniMetric(title: String, value: String) -> some View {
        VStack(spacing: 2) {
            Text(title)
                .font(.system(size: 8, weight: .bold))
                .foregroundStyle(AppTheme.inkSecondary)
            Text(value)
                .font(.caption2.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(AppTheme.inkPrimary)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(AppTheme.bgChip)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func shortMonthDay(_ date: Date) -> String {
        let df = DateFormatter()
        df.locale = Locale(identifier: "es_MX")
        df.dateFormat = "d MMM"
        return df.string(from: date)
    }

    private func makeBlankScan() -> InBodyScan {
        let now = Date()
        return InBodyScan(
            id: "inbody-\(DateKeyFormatter.localDateKey(from: now))-\(UUID().uuidString.prefix(5))",
            profileId: store.activeProfile.id,
            measuredAt: now,
            dateKey: DateKeyFormatter.localDateKey(from: now),
            inBodyScore: nil,
            weightKg: store.latestInBodyScan?.weightKg ?? 70.0,
            skeletalMuscleMassKg: store.latestInBodyScan?.skeletalMuscleMassKg ?? 33.5,
            bodyFatMassKg: store.latestInBodyScan?.bodyFatMassKg ?? 10.5,
            bodyFatPercent: store.latestInBodyScan?.bodyFatPercent ?? 15.0,
            bmi: nil,
            bmrKcal: store.latestInBodyScan?.bmrKcal,
            visceralFatLevel: store.latestInBodyScan?.visceralFatLevel,
            waistHipRatio: nil,
            obesityDegreePct: nil,
            totalBodyWaterL: nil,
            proteinKg: nil,
            mineralsKg: nil,
            idealWeightKg: nil,
            weightControlKg: nil,
            fatControlKg: nil,
            muscleControlKg: nil,
            segmentalLean: nil,
            segmentalFat: nil,
            sourceName: "Registro manual",
            notes: nil
        )
    }

    // MARK: - OCR & PDF Handlers

    private func handlePickedPhoto(_ item: PhotosPickerItem) async {
        isScanning = true
        defer {
            isScanning = false
            selectedPhotoItem = nil
        }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                store.notify("No se pudo cargar la foto seleccionada.")
                return
            }
            #if canImport(UIKit)
            let parsed = try await store.scanInBodyFromImageData(data)
            draftBanner = String(
                format: "Apple Vision OCR: %.1f kg · %.1f kg MME · %.1f%% grasa%@. Verifica y toca Guardar.",
                parsed.weightKg,
                parsed.skeletalMuscleMassKg,
                parsed.bodyFatPercent,
                parsed.inBodyScore.map { " · \($0)/100" } ?? ""
            )
            draftScan = parsed
            #endif
        } catch {
            store.notify(error.localizedDescription)
        }
    }

    private func handlePickedPDF(_ url: URL) {
        do {
            let parsed = try store.scanInBodyFromPDF(url: url)
            draftBanner = String(
                format: "PDF InBody: %.1f kg · %.1f kg MME · %.1f%% grasa%@. Verifica y toca Guardar.",
                parsed.weightKg,
                parsed.skeletalMuscleMassKg,
                parsed.bodyFatPercent,
                parsed.inBodyScore.map { " · \($0)/100" } ?? ""
            )
            draftScan = parsed
        } catch {
            store.notify(error.localizedDescription)
        }
    }
}

// MARK: - Editor / Confirmación InBody Sheet

struct InBodyEditorSheet: View {
    @Environment(\.dismiss) private var dismiss
    let originalScan: InBodyScan
    let bannerMessage: String?
    let onSave: (InBodyScan) -> Void

    @State private var measuredAt: Date
    @State private var scoreText: String
    @State private var weightText: String
    @State private var muscleText: String
    @State private var fatKgText: String
    @State private var fatPctText: String
    @State private var bmrText: String
    @State private var visceralText: String
    @State private var bmiText: String
    @State private var whrText: String
    @State private var waterText: String
    @State private var proteinText: String
    @State private var mineralsText: String
    @State private var sourceName: String
    @State private var notesText: String

    init(scan: InBodyScan, bannerMessage: String?, onSave: @escaping (InBodyScan) -> Void) {
        self.originalScan = scan
        self.bannerMessage = bannerMessage
        self.onSave = onSave
        _measuredAt = State(initialValue: scan.measuredAt)
        _scoreText = State(initialValue: scan.inBodyScore.map(String.init) ?? "")
        _weightText = State(initialValue: scan.weightKg > 0 ? String(format: "%.1f", scan.weightKg) : "")
        _muscleText = State(initialValue: scan.skeletalMuscleMassKg > 0 ? String(format: "%.1f", scan.skeletalMuscleMassKg) : "")
        _fatKgText = State(initialValue: scan.bodyFatMassKg > 0 ? String(format: "%.1f", scan.bodyFatMassKg) : "")
        _fatPctText = State(initialValue: scan.bodyFatPercent > 0 ? String(format: "%.1f", scan.bodyFatPercent) : "")
        _bmrText = State(initialValue: scan.bmrKcal.map(String.init) ?? "")
        _visceralText = State(initialValue: scan.visceralFatLevel.map(String.init) ?? "")
        _bmiText = State(initialValue: scan.bmi.map { String(format: "%.1f", $0) } ?? "")
        _whrText = State(initialValue: scan.waistHipRatio.map { String(format: "%.2f", $0) } ?? "")
        _waterText = State(initialValue: scan.totalBodyWaterL.map { String(format: "%.1f", $0) } ?? "")
        _proteinText = State(initialValue: scan.proteinKg.map { String(format: "%.1f", $0) } ?? "")
        _mineralsText = State(initialValue: scan.mineralsKg.map { String(format: "%.2f", $0) } ?? "")
        _sourceName = State(initialValue: scan.sourceName)
        _notesText = State(initialValue: scan.notes ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                if let bannerMessage {
                    Section {
                        Label(bannerMessage, systemImage: "sparkles")
                            .font(.caption)
                            .foregroundStyle(AppTheme.accentGreen)
                    }
                }

                Section("Medición") {
                    DatePicker("Fecha", selection: $measuredAt, displayedComponents: [.date, .hourAndMinute])
                    TextField("Origen (ej. LookinBody 120 · Dic 2026)", text: $sourceName)
                    TextField("Puntuación InBody (/100)", text: $scoreText)
                        .keyboardType(.numberPad)
                }

                Section("Músculo y Grasa (Principal)") {
                    labeledField("Peso (kg)", text: $weightText)
                    labeledField("Músculo Esquelético MME (kg)", text: $muscleText)
                    labeledField("% Grasa Corporal (PGC)", text: $fatPctText)
                    labeledField("Masa Grasa (kg)", text: $fatKgText)
                }

                Section("Metabolismo y Riesgo") {
                    TextField("Tasa Metabólica Basal BMR (kcal)", text: $bmrText)
                        .keyboardType(.numberPad)
                    TextField("Nivel de Grasa Visceral", text: $visceralText)
                        .keyboardType(.numberPad)
                    labeledField("IMC (kg/m²)", text: $bmiText)
                    labeledField("Relación Cintura-Cadera", text: $whrText)
                }

                Section("Composición (Opcional)") {
                    labeledField("Agua Corporal Total (L)", text: $waterText)
                    labeledField("Proteínas (kg)", text: $proteinText)
                    labeledField("Minerales (kg)", text: $mineralsText)
                    TextField("Notas (ej. en ayunas, post-entreno)", text: $notesText)
                }
            }
            .navigationTitle("Medición InBody")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        saveAndClose()
                    }
                    .fontWeight(.bold)
                }
            }
        }
    }

    private func labeledField(_ placeholder: String, text: Binding<String>) -> some View {
        HStack {
            Text(placeholder)
                .font(.caption)
                .foregroundStyle(.secondary)
            Spacer()
            TextField("—", text: text)
                .keyboardType(.decimalPad)
                .multilineTextAlignment(.trailing)
                .frame(width: 90)
        }
    }

    private func parseDouble(_ text: String) -> Double? {
        Double(text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: "."))
    }

    private func saveAndClose() {
        let weight = parseDouble(weightText) ?? originalScan.weightKg
        let muscle = parseDouble(muscleText) ?? originalScan.skeletalMuscleMassKg
        let parsedFatKg = parseDouble(fatKgText)
        let parsedFatPct = parseDouble(fatPctText)

        let fatKg: Double
        let fatPct: Double
        if let kg = parsedFatKg, let pct = parsedFatPct {
            fatKg = kg
            fatPct = pct
        } else if let pct = parsedFatPct, weight > 0 {
            fatPct = pct
            fatKg = ((weight * pct / 100.0) * 10).rounded() / 10
        } else if let kg = parsedFatKg, weight > 0 {
            fatKg = kg
            fatPct = ((kg / weight) * 1000).rounded() / 10
        } else {
            fatKg = originalScan.bodyFatMassKg
            fatPct = originalScan.bodyFatPercent
        }

        var updated = originalScan
        updated.measuredAt = measuredAt
        updated.dateKey = DateKeyFormatter.localDateKey(from: measuredAt)
        updated.inBodyScore = Int(scoreText.trimmingCharacters(in: .whitespaces))
        updated.weightKg = weight
        updated.skeletalMuscleMassKg = muscle
        updated.bodyFatMassKg = fatKg
        updated.bodyFatPercent = fatPct
        updated.bmrKcal = Int(bmrText.trimmingCharacters(in: .whitespaces))
        updated.visceralFatLevel = Int(visceralText.trimmingCharacters(in: .whitespaces))
        updated.bmi = parseDouble(bmiText)
        updated.waistHipRatio = parseDouble(whrText)
        updated.totalBodyWaterL = parseDouble(waterText)
        updated.proteinKg = parseDouble(proteinText)
        updated.mineralsKg = parseDouble(mineralsText)
        updated.sourceName = sourceName.trimmingCharacters(in: .whitespaces).isEmpty ? "InBody" : sourceName
        updated.notes = notesText.trimmingCharacters(in: .whitespaces).isEmpty ? nil : notesText

        onSave(updated)
        dismiss()
    }
}
