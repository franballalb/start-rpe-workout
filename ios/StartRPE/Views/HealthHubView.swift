import SwiftUI
import UniformTypeIdentifiers

struct HealthHubView: View {
    @Bindable var store: AppStore
    @State private var showPdfImporter = false
    @State private var editingDiet: DietPlan?
    @State private var expandedMealId: String? = "meal-1"

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    Picker("Sección HealthHub", selection: $store.healthSection) {
                        ForEach(AppStore.HealthSection.allCases) { sec in
                            Text(sec.rawValue).tag(sec)
                        }
                    }
                    .pickerStyle(.segmented)

                    switch store.healthSection {
                    case .coach:
                        coachSection
                    case .watch:
                        watchSection
                    case .diet:
                        dietSection
                    case .inBody:
                        InBodySectionView(store: store)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .background(AppTheme.bgScreen)
            .navigationTitle("HealthHub")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    ProfileSwitcherMenu(store: store)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    if store.healthSection == .diet {
                        Button {
                            showPdfImporter = true
                        } label: {
                            Label("Subir PDF", systemImage: "doc.badge.plus")
                                .font(.caption.weight(.semibold))
                        }
                    } else {
                        Button {
                            Task { await store.syncHealthKit() }
                        } label: {
                            if store.isSyncingHealthKit {
                                ProgressView()
                            } else {
                                Label("Salud", systemImage: "arrow.triangle.2.circlepath")
                                    .font(.caption.weight(.semibold))
                            }
                        }
                    }
                }
            }
            .fileImporter(
                isPresented: $showPdfImporter,
                allowedContentTypes: [.pdf],
                allowsMultipleSelection: false
            ) { result in
                if case .success(let urls) = result, let url = urls.first {
                    store.importDietPDF(from: url)
                }
            }
            .sheet(item: $editingDiet) { plan in
                EditDietSheet(plan: plan) { updated in
                    store.updateDietPlan(updated)
                }
            }
        }
    }

    // MARK: - 1. Coach (Bevel Style)

    private var coachSection: some View {
        let report = store.bevelReport
        let recColor: Color = {
            switch report.readinessLevel {
            case .recover: return AppTheme.accentRed
            case .moderate: return AppTheme.accentViolet
            default: return AppTheme.accentGreen
            }
        }()
        let strainColor: Color = report.strainPct > report.targetStrainMax + 5 ? AppTheme.accentAmber : AppTheme.accentGreen

        return VStack(spacing: 14) {
            VStack(spacing: 14) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(report.readinessLabel)
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)
                        Text("Readiness \(report.readinessScore.map(String.init) ?? "—")/100 · \(store.activeProfile.name)")
                            .font(.caption)
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                    Spacer()
                    Button {
                        Task { await store.syncHealthKit() }
                    } label: {
                        Text(store.isSyncingHealthKit ? "Sincronizando..." : "↻ Apple Salud")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(AppTheme.accentGreen)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(AppTheme.bgHist)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(AppTheme.bgForest, lineWidth: 1))
                    }
                    .disabled(store.isSyncingHealthKit)
                }

                HStack(spacing: 8) {
                    BevelRingView(
                        pct: report.recoveryPct,
                        color: recColor,
                        title: "Recuperación",
                        subtitle: report.healthMonitor.first(where: { $0.id == "hrv" })?.valueLabel ?? "HRV"
                    )
                    BevelRingView(
                        pct: report.sleepPct,
                        color: AppTheme.accentVioletLight,
                        title: "Sueño",
                        subtitle: report.healthMonitor.first(where: { $0.id == "sleep" })?.valueLabel ?? "Meta 7h30m"
                    )
                    BevelRingView(
                        pct: report.strainPct,
                        color: strainColor,
                        title: "Esfuerzo",
                        subtitle: "Meta \(report.targetStrainMin)–\(report.targetStrainMax)%"
                    )
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text("DIRECTIVA DE HOY")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundStyle(AppTheme.inkSecondary)
                    Text(report.headline)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(AppTheme.inkPrimary)
                    Text(report.summary)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.inkSecondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(11)
                .background(AppTheme.bgChip)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .darkCard(radius: 25)

            // Energy Bank
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Energy Bank")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)
                        Text(report.energyBankLabel)
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                    Spacer()
                    Text(report.energyBankPct.map { "\($0)%" } ?? "—")
                        .font(.title3.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle((report.energyBankPct ?? 70) < 30 ? AppTheme.accentRed : AppTheme.accentGreen)
                }
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(AppTheme.bgSurface)
                        Capsule()
                            .fill(
                                LinearGradient(
                                    colors: (report.energyBankPct ?? 70) < 40
                                        ? [AppTheme.accentRed, AppTheme.accentAmber]
                                        : [AppTheme.accentViolet, AppTheme.accentGreen],
                                    startPoint: .leading,
                                    endPoint: .trailing
                                )
                            )
                            .frame(width: geo.size.width * CGFloat(report.energyBankPct ?? 0) / 100.0)
                    }
                }
                .frame(height: 10)
            }
            .darkCard(radius: 20)

            // Health Monitor (14d baseline)
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Monitor de Salud (vs. base 14d)")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)
                    Spacer()
                    Text("Signos vitales")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.inkSecondary)
                }

                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                    ForEach(report.healthMonitor) { item in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(item.label.uppercased())
                                    .font(.system(size: 9, weight: .semibold))
                                    .foregroundStyle(AppTheme.inkSecondary)
                                Spacer()
                                Text(item.statusLabel.uppercased())
                                    .font(.system(size: 8, weight: .bold))
                                    .padding(.horizontal, 6)
                                    .padding(.vertical, 2)
                                    .background(vitalPillBackground(item.status))
                                    .foregroundStyle(vitalPillForeground(item.status))
                                    .clipShape(Capsule())
                            }
                            Text(item.valueLabel)
                                .font(.title3.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(AppTheme.inkPrimary)
                            Text(item.baselineLabel)
                                .font(.caption2)
                                .foregroundStyle(AppTheme.inkSecondary)
                                .lineLimit(1)
                        }
                        .padding(11)
                        .background(AppTheme.bgChip)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
                    }
                }
            }
            .darkCard(radius: 22)

            // Coach Recommendations
            VStack(alignment: .leading, spacing: 10) {
                Text("Recomendaciones del Coach (\(report.recommendations.count))")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(AppTheme.inkPrimary)

                ForEach(report.recommendations) { rec in
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(rec.title)
                                .font(.caption.weight(.bold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Spacer()
                            Text(severityLabel(rec.severity))
                                .font(.system(size: 9, weight: .bold))
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2)
                                .background(severityColor(rec.severity).opacity(0.18))
                                .foregroundStyle(severityColor(rec.severity))
                                .clipShape(Capsule())
                        }
                        Text(rec.detail)
                            .font(.caption)
                            .foregroundStyle(AppTheme.inkRow)

                        if let action = rec.quickAction, let lbl = rec.quickActionLabel {
                            Button {
                                store.executeCoachAction(action)
                            } label: {
                                Text("\(lbl) →")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(AppTheme.inkPrimary)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 6)
                                    .background(AppTheme.bgSurface)
                                    .clipShape(Capsule())
                            }
                            .padding(.top, 2)
                        }
                    }
                    .padding(12)
                    .background(rec.severity == .positive ? AppTheme.bgHist : AppTheme.bgChip)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(rec.severity == .action ? AppTheme.accentRed.opacity(0.45) : AppTheme.rule, lineWidth: 1)
                    )
                }
            }
            .darkCard(radius: 22)
        }
    }

    // MARK: - 2. Watch & Sleep (Native HealthKit)

    private var watchSection: some View {
        VStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Apple Watch + HealthKit")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)
                        Text("Lectura nativa directa (sin Atajos): workouts, FC, sueño, HRV y pasos.")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                }
                HStack(spacing: 8) {
                    Button {
                        Task { await store.syncHealthKit() }
                    } label: {
                        HStack {
                            Image(systemName: "applewatch")
                            Text(store.isSyncingHealthKit ? "Sincronizando..." : "Sincronizar Apple Salud")
                        }
                        .font(.caption.weight(.bold))
                        .foregroundStyle(.black)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(AppTheme.accentGreen)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                    .disabled(store.isSyncingHealthKit)

                    Button {
                        store.loadDemoWatchData()
                    } label: {
                        Text("Demo")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(AppTheme.inkPrimary)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 10)
                            .background(AppTheme.bgChip)
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(AppTheme.rule, lineWidth: 1))
                    }
                }
            }
            .darkCard()

            // Workouts Apple Watch list
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text("Workouts Apple Watch (\(store.profileWatchWorkouts.count))")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)
                    Spacer()
                    if !store.profileWatchWorkouts.isEmpty && !store.profileSessions.isEmpty {
                        Button("Auto-vincular") {
                            let n = store.autoLinkWatchWorkouts(forProfileId: store.activeProfile.id)
                            store.notify(n > 0 ? "Se vincularon \(n) entreno(s)." : "No hay nuevas coincidencias.")
                        }
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(AppTheme.accentGreen)
                    }
                }

                if store.profileWatchWorkouts.isEmpty {
                    Text("Aún no hay entrenamientos importados para \(store.activeProfile.name). Pulsa “Sincronizar Apple Salud” en tu iPhone o “Demo” en el simulador.")
                        .font(.caption)
                        .foregroundStyle(AppTheme.inkSecondary)
                } else {
                    ForEach(store.profileWatchWorkouts) { w in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(w.spanishActivityLabel)
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(AppTheme.inkPrimary)
                                    Text("\(DateKeyFormatter.shortDate(w.startedAt)) · \(DateKeyFormatter.shortTime(w.startedAt)) · \(w.sourceName)")
                                        .font(.caption2)
                                        .foregroundStyle(AppTheme.inkSecondary)
                                }
                                Spacer()
                                Button(role: .destructive) {
                                    store.deleteWatchWorkout(w.id)
                                } label: {
                                    Image(systemName: "xmark")
                                        .font(.caption2)
                                        .foregroundStyle(AppTheme.inkSecondary)
                                }
                            }

                            HStack(spacing: 6) {
                                telemetryChip("\(max(1, w.durationSeconds / 60)) min")
                                if let kcal = w.activeCalories {
                                    telemetryChip("\(kcal) kcal")
                                }
                                if let avgHr = w.avgHeartRate {
                                    let maxTxt = w.maxHeartRate.map { " · \($0) max" } ?? ""
                                    telemetryChip("♥ \(avgHr) avg\(maxTxt)", isHr: true)
                                }
                                Spacer()
                                let isCardioSaved = store.profileCardioSessions.contains { $0.linkedWatchWorkoutId == w.id }
                                Button {
                                    store.importWatchWorkoutAsCardio(w)
                                } label: {
                                    Text(isCardioSaved ? "✓ Cardio" : "+ Cardio")
                                        .font(.system(size: 10, weight: .bold))
                                        .foregroundStyle(isCardioSaved ? AppTheme.accentGreen : .black)
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 4)
                                        .background(isCardioSaved ? AppTheme.bgHist : AppTheme.accentGreen)
                                        .clipShape(Capsule())
                                }
                            }

                            Divider().overlay(AppTheme.rule)

                            if let linkedId = w.linkedSessionId,
                               let session = store.profileSessions.first(where: { $0.id == linkedId }) {
                                HStack {
                                    Text("✓ \(session.routineDayName) · \(DateKeyFormatter.shortDate(session.startedAt))")
                                        .font(.caption2.weight(.semibold))
                                        .foregroundStyle(AppTheme.accentGreen)
                                    Spacer()
                                    Button("Desvincular") {
                                        store.linkWatchWorkout(w.id, toSession: nil)
                                    }
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkSecondary)
                                }
                            } else if !store.profileSessions.isEmpty {
                                Menu {
                                    ForEach(store.profileSessions.prefix(15)) { s in
                                        Button("\(s.routineDayName) · \(DateKeyFormatter.shortDate(s.startedAt)) (\(s.sets.count) series)") {
                                            store.linkWatchWorkout(w.id, toSession: s.id)
                                        }
                                    }
                                } label: {
                                    HStack {
                                        Text("Vincular con una sesión START RPE...")
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.accentVioletLight)
                                        Spacer()
                                        Image(systemName: "chevron.up.chevron.down")
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.inkSecondary)
                                    }
                                }
                            } else {
                                Text("Guarda una sesión en Entrenar para vincular este workout.")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkSecondary)
                            }
                        }
                        .padding(12)
                        .background(AppTheme.bgChip)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
                    }
                }
            }
            .darkCard()

            // Daily Sleep & Biometrics
            VStack(alignment: .leading, spacing: 10) {
                Text("Sueño y biometría diaria")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(AppTheme.inkPrimary)

                if store.profileDailyHealth.isEmpty {
                    Text("Sin registros diarios todavía.")
                        .font(.caption)
                        .foregroundStyle(AppTheme.inkSecondary)
                } else {
                    ForEach(store.profileDailyHealth.prefix(14)) { entry in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\(entry.dateKey) · Sueño \(DateKeyFormatter.formatMinutes(entry.sleepDurationMinutes))")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(AppTheme.inkPrimary)
                                Text(dailyMetricsLine(entry))
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkSecondary)
                            }
                            Spacer()
                        }
                        .padding(.vertical, 4)
                    }
                }
            }
            .darkCard()
        }
    }

    // MARK: - 3. Diet PDF & Daily Adherence

    private var dietSection: some View {
        let plan = store.activeDietPlan
        let adherence = DietPDFParser.computeAdherence(plan: plan, entry: store.todayHealthRecord)

        return VStack(spacing: 14) {
            if let plan {
                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(plan.name)
                                .font(.headline)
                                .foregroundStyle(AppTheme.inkPrimary)
                            Text([plan.goalLabel, plan.durationWeeks.map { "\($0) sem" }, plan.nutritionist].compactMap { $0 }.joined(separator: " · "))
                                .font(.caption2)
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                        Spacer()
                        Button("Editar") {
                            editingDiet = plan
                        }
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(AppTheme.inkPrimary)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(AppTheme.bgChip)
                        .clipShape(Capsule())
                    }

                    HStack(spacing: 6) {
                        macroPill(value: plan.targetCalories.map { "\($0)" } ?? "—", label: "KCAL", green: true)
                        macroPill(value: plan.proteinGrams.map { "\($0)g" } ?? "—", label: "PROT")
                        macroPill(value: plan.carbsGrams.map { "\($0)g" } ?? "—", label: "CARBS")
                        macroPill(value: plan.fatGrams.map { "\($0)g" } ?? "—", label: "GRASAS")
                    }

                    // Progress bar
                    VStack(spacing: 6) {
                        HStack {
                            Text("Adherencia hoy: \(adherence.mealsDone)/\(adherence.mealsTotal) comidas · \(adherence.suppsDone)/\(adherence.suppsTotal) supl.")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.inkSecondary)
                            Spacer()
                            Text("\(adherence.pct)%")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(AppTheme.accentGreen)
                        }
                        ProgressView(value: Double(adherence.pct), total: 100.0)
                            .tint(AppTheme.accentGreen)
                    }

                    Divider().overlay(AppTheme.rule)

                    // Water + Free day
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(String(format: "Agua: %.1f / %.1f L", adherence.waterLiters, adherence.waterTarget))
                                .font(.caption.weight(.bold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Text("Hidratación diaria")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                        Spacer()
                        Button("−0.5L") { store.adjustWater(by: -0.5) }
                            .font(.caption2.weight(.semibold))
                            .padding(.horizontal, 9)
                            .padding(.vertical, 6)
                            .background(AppTheme.bgChip)
                            .clipShape(Capsule())
                        Button("+0.5L") { store.adjustWater(by: 0.5) }
                            .font(.caption2.weight(.semibold))
                            .padding(.horizontal, 9)
                            .padding(.vertical, 6)
                            .background(AppTheme.bgChip)
                            .clipShape(Capsule())
                        Button(adherence.isFreeDay ? "✓ Libre" : "Día libre") {
                            store.toggleFreeDay()
                        }
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(adherence.isFreeDay ? .white : AppTheme.inkSecondary)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 6)
                        .background(adherence.isFreeDay ? AppTheme.accentViolet : AppTheme.bgChip)
                        .clipShape(Capsule())
                    }
                }
                .darkCard()

                // Comidas extra fuera de dieta y calculadora de ajuste
                ExtraFoodRebalanceCard(store: store, plan: plan)

                // Meals checklist
                VStack(alignment: .leading, spacing: 10) {
                    Text("Comidas de hoy")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)

                    ForEach(plan.meals) { meal in
                        let isDone = store.todayHealthRecord?.completedMealIds.contains(meal.id) ?? false
                        let isExpanded = expandedMealId == meal.id
                        VStack(alignment: .leading, spacing: 8) {
                            HStack(alignment: .top, spacing: 10) {
                                Button {
                                    store.toggleMeal(meal.id)
                                } label: {
                                    Image(systemName: isDone ? "checkmark.circle.fill" : "circle")
                                        .font(.title3)
                                        .foregroundStyle(isDone ? AppTheme.accentGreen : AppTheme.inkSecondary)
                                }

                                VStack(alignment: .leading, spacing: 4) {
                                    Text("\(meal.name)\(meal.timeWindow.map { " · \($0)" } ?? "")")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(AppTheme.inkPrimary)
                                    if let chips = meal.equivalents?.chips, !chips.isEmpty {
                                        HStack(spacing: 4) {
                                            ForEach(chips, id: \.self) { chip in
                                                Text(chip)
                                                    .font(.system(size: 10, weight: .medium))
                                                    .foregroundStyle(AppTheme.inkSecondary)
                                                    .padding(.horizontal, 6)
                                                    .padding(.vertical, 2)
                                                    .background(AppTheme.bgSurface)
                                                    .clipShape(Capsule())
                                            }
                                        }
                                    }
                                }
                                Spacer()
                                Button(isExpanded ? "Ocultar" : "Ver menú") {
                                    expandedMealId = isExpanded ? nil : meal.id
                                }
                                .font(.caption2)
                                .foregroundStyle(AppTheme.inkSecondary)
                            }

                            if isExpanded {
                                VStack(alignment: .leading, spacing: 4) {
                                    ForEach(meal.items, id: \.self) { item in
                                        Text("• \(item)")
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.inkRow)
                                    }
                                }
                                .padding(.leading, 30)
                            }
                        }
                        .padding(11)
                        .background(isDone ? AppTheme.bgHist : AppTheme.bgChip)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16)
                                .stroke(isDone ? AppTheme.accentGreen : AppTheme.rule, lineWidth: 1)
                        )
                    }
                }
                .darkCard()

                // Supplements (Vitamina D: recordatorio solo los domingos)
                if !plan.supplements.isEmpty {
                    let dueSupps = DietPDFParser.dueSupplements(for: plan)
                    let sundaySupps = DietPDFParser.sundayOnlySupplements(for: plan)
                    let isSundayToday = DietPDFParser.isSunday()

                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("Suplementos del día")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Spacer()
                            if isSundayToday && !sundaySupps.isEmpty {
                                Text("☀️ Domingo · Vit. D")
                                    .font(.system(size: 10, weight: .bold))
                                    .foregroundStyle(AppTheme.accentAmber)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(AppTheme.accentAmber.opacity(0.16))
                                    .clipShape(Capsule())
                            }
                        }

                        if isSundayToday && !sundaySupps.isEmpty {
                            HStack(spacing: 8) {
                                Image(systemName: "sun.max.fill")
                                    .foregroundStyle(AppTheme.accentAmber)
                                Text("Hoy es domingo: toca tu toma semanal de \(sundaySupps.joined(separator: ", ")) (1×/semana).")
                                    .font(.caption2.weight(.semibold))
                                    .foregroundStyle(AppTheme.inkPrimary)
                            }
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(AppTheme.accentAmber.opacity(0.14))
                            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 12).stroke(AppTheme.accentAmber.opacity(0.45), lineWidth: 1))
                        }

                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 140), spacing: 6)], spacing: 6) {
                            ForEach(dueSupps, id: \.self) { supp in
                                let taken = store.todayHealthRecord?.completedSupplements.contains(supp) ?? false
                                let isVitD = DietPDFParser.isSundayOnlySupplement(supp)
                                Button {
                                    store.toggleSupplement(supp)
                                } label: {
                                    HStack(spacing: 6) {
                                        Image(systemName: taken ? "checkmark.circle.fill" : (isVitD ? "sun.max.circle" : "circle"))
                                            .font(.caption)
                                        Text(supp)
                                            .font(.caption2.weight(taken || isVitD ? .bold : .regular))
                                            .lineLimit(1)
                                    }
                                    .foregroundStyle(taken ? AppTheme.accentGreen : (isVitD ? AppTheme.accentAmber : AppTheme.inkRow))
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 8)
                                    .background(taken ? AppTheme.bgHist : (isVitD ? AppTheme.accentAmber.opacity(0.12) : AppTheme.bgChip))
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 12)
                                            .stroke(taken ? AppTheme.accentGreen : (isVitD ? AppTheme.accentAmber.opacity(0.5) : AppTheme.rule), lineWidth: 1)
                                    )
                                }
                            }
                        }

                        if !isSundayToday && !sundaySupps.isEmpty {
                            HStack(spacing: 6) {
                                Image(systemName: "calendar.badge.clock")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkSecondary)
                                Text("\(sundaySupps.joined(separator: ", ")) · Toma semanal (recordatorio solo los domingos).")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkSecondary)
                            }
                            .padding(.top, 2)
                        }
                    }
                    .darkCard()
                }

                // Lab studies & Anthropometry
                if plan.labStudiesNote != nil || plan.anthropometry != nil || !plan.freeFoods.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Detalles y Antropometría")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)

                        if let lab = plan.labStudiesNote {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("ESTUDIOS CLÍNICOS")
                                    .font(.system(size: 10, weight: .bold))
                                    .foregroundStyle(AppTheme.accentVioletLight)
                                Text(lab)
                                    .font(.caption)
                                    .foregroundStyle(AppTheme.inkPrimary)
                            }
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(AppTheme.bgChip)
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                        }

                        if let anthro = plan.anthropometry {
                            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 6) {
                                if let waist = anthro.waistCm {
                                    anthroTile("Cintura", String(format: "%.1f cm", waist))
                                }
                                if let quad = anthro.quadCm {
                                    anthroTile("Cuádriceps", String(format: "%.0f cm", quad))
                                }
                                if let folds = anthro.skinfoldsMm {
                                    ForEach(folds.keys.sorted(), id: \.self) { k in
                                        if let v = folds[k] {
                                            anthroTile(k, String(format: "%.0f mm", v))
                                        }
                                    }
                                }
                            }
                        }
                    }
                    .darkCard()
                }
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Sube tu dieta en PDF")
                        .font(.headline)
                        .foregroundStyle(AppTheme.inkPrimary)
                    Text("Usa PDFKit nativo de tu iPhone para importar tu plan nutricional (calorías, equivalentes SMAE o macros, comidas, suplementos y antropometría) de forma privada para \(store.activeProfile.name).")
                        .font(.caption)
                        .foregroundStyle(AppTheme.inkSecondary)
                    Button {
                        showPdfImporter = true
                    } label: {
                        Text("+ Seleccionar PDF de Dieta")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.black)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(AppTheme.accentGreen)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
                .darkCard()
            }
        }
    }

    // MARK: - Small UI Helpers

    private func telemetryChip(_ text: String, isHr: Bool = false) -> some View {
        Text(text)
            .font(.caption2.weight(.medium))
            .monospacedDigit()
            .foregroundStyle(isHr ? Color(hex: 0xF87171) : AppTheme.inkRow)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(AppTheme.bgSurface)
            .clipShape(Capsule())
    }

    private func macroPill(value: String, label: String, green: Bool = false) -> some View {
        VStack(spacing: 2) {
            Text(value)
                .font(.subheadline.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(green ? AppTheme.accentGreen : AppTheme.inkPrimary)
            Text(label)
                .font(.system(size: 9, weight: .semibold))
                .foregroundStyle(AppTheme.inkSecondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(AppTheme.bgChip)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.rule, lineWidth: 1))
    }

    private func anthroTile(_ k: String, _ v: String) -> some View {
        HStack {
            Text(k).font(.caption2).foregroundStyle(AppTheme.inkSecondary)
            Spacer()
            Text(v).font(.caption2.weight(.bold)).foregroundStyle(AppTheme.inkPrimary)
        }
        .padding(.horizontal, 9)
        .padding(.vertical, 7)
        .background(AppTheme.bgChip)
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func dailyMetricsLine(_ entry: DailyHealthRecord) -> String {
        var parts: [String] = []
        if let d = entry.sleepDeepMinutes { parts.append("Prof. \(d)m") }
        if let r = entry.sleepRemMinutes { parts.append("REM \(r)m") }
        if let rhr = entry.restingHeartRate { parts.append("FC \(rhr) bpm") }
        if let hrv = entry.hrvMs { parts.append("HRV \(hrv) ms") }
        if let st = entry.steps { parts.append("\(st) pasos") }
        return parts.isEmpty ? entry.sourceName : parts.joined(separator: " · ")
    }

    private func vitalPillBackground(_ status: VitalStatus) -> Color {
        switch status {
        case .optimal: return AppTheme.bgHist
        case .elevated, .low: return AppTheme.accentRed.opacity(0.16)
        case .normal: return AppTheme.accentViolet.opacity(0.18)
        case .noData: return AppTheme.bgSurface
        }
    }

    private func vitalPillForeground(_ status: VitalStatus) -> Color {
        switch status {
        case .optimal: return AppTheme.accentGreen
        case .elevated, .low: return Color(hex: 0xF87171)
        case .normal: return AppTheme.accentVioletLight
        case .noData: return AppTheme.inkSecondary
        }
    }

    private func severityLabel(_ s: CoachSeverity) -> String {
        switch s {
        case .action: return "ACCIÓN"
        case .warning: return "ATENCIÓN"
        case .positive: return "ÓPTIMO"
        case .info: return "TIP"
        }
    }

    private func severityColor(_ s: CoachSeverity) -> Color {
        switch s {
        case .action: return AppTheme.accentRed
        case .warning: return AppTheme.accentAmber
        case .positive: return AppTheme.accentGreen
        case .info: return AppTheme.accentVioletLight
        }
    }
}

struct EditDietSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State var plan: DietPlan
    let onSave: (DietPlan) -> Void

    @State private var caloriesText: String
    @State private var proteinText: String
    @State private var carbsText: String
    @State private var fatText: String
    @State private var waterText: String

    init(plan: DietPlan, onSave: @escaping (DietPlan) -> Void) {
        self._plan = State(initialValue: plan)
        self.onSave = onSave
        self._caloriesText = State(initialValue: plan.targetCalories.map(String.init) ?? "")
        self._proteinText = State(initialValue: plan.proteinGrams.map(String.init) ?? "")
        self._carbsText = State(initialValue: plan.carbsGrams.map(String.init) ?? "")
        self._fatText = State(initialValue: plan.fatGrams.map(String.init) ?? "")
        self._waterText = State(initialValue: String(format: "%.1f", plan.waterTargetLiters))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Plan nutricional") {
                    TextField("Nombre", text: $plan.name)
                    Picker("Objetivo", selection: $plan.goalType) {
                        ForEach(DietGoalType.allCases) { g in
                            Text(g.displayName).tag(g)
                        }
                    }
                }
                Section("Calorías y Macros diarios") {
                    TextField("Calorías (kcal)", text: $caloriesText).keyboardType(.numberPad)
                    TextField("Proteína (g)", text: $proteinText).keyboardType(.numberPad)
                    TextField("Carbohidratos (g)", text: $carbsText).keyboardType(.numberPad)
                    TextField("Grasas (g)", text: $fatText).keyboardType(.numberPad)
                    TextField("Agua diaria (L)", text: $waterText).keyboardType(.decimalPad)
                }
            }
            .navigationTitle("Editar metas")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        var updated = plan
                        updated.goalLabel = updated.goalType.displayName
                        updated.targetCalories = Int(caloriesText)
                        updated.proteinGrams = Int(proteinText)
                        updated.carbsGrams = Int(carbsText)
                        updated.fatGrams = Int(fatText)
                        updated.waterTargetLiters = Double(waterText.replacingOccurrences(of: ",", with: ".")) ?? 2.5
                        updated.macrosEstimatedFromEquivalents = false
                        onSave(updated)
                        dismiss()
                    }
                }
            }
        }
    }
}
