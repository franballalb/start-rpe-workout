import Combine
import SwiftUI

struct DraftSetRow: Identifiable {
    let id = UUID()
    var weight: Double
    var reps: Int
    var rpe: Double
    var quality: RepQuality
    var isWarmup: Bool = false
    var done: Bool
}

struct TrainView: View {
    @Bindable var store: AppStore
    @State private var drafts: [String: [DraftSetRow]] = [:]

    // Juice Dual Timer: Cronómetro de sesión + Temporizador de descanso
    @State private var timerMode: TimerMode = .stopwatch
    @State private var stopwatchSeconds: Int = 0
    @State private var stopwatchRunning: Bool = false
    @State private var restDefault: Int = 90
    @State private var restSeconds: Int = 90
    @State private var restRunning: Bool = false
    @State private var swappingExercise: RoutineExercise?
    @State private var showAddExerciseSheet = false
    @State private var showSuggestionsSheet = false
    @State private var showThemeSheet = false

    enum TimerMode: String, CaseIterable, Identifiable {
        case stopwatch = "Sesión"
        case rest = "Descanso"
        var id: String { rawValue }
    }

    private let timer = Timer.publish(every: 1, on: .main, in: .common).autoconnect()
    private let rpeSteps: [Double] = [6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5, 10.0]
    private let restPresets: [Int] = [60, 90, 120, 180]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    // Selector Fuerza | Cardio
                    Picker("Modo de entrenamiento", selection: $store.trainMode) {
                        ForEach(AppStore.TrainMode.allCases) { mode in
                            Text(mode.rawValue).tag(mode)
                        }
                    }
                    .pickerStyle(.segmented)

                    bevelBanner

                    if store.trainMode == .cardio {
                        CardioTrainPanel(store: store)
                    } else {
                        strengthContent
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .background(AppTheme.bgScreen)
            .navigationTitle("Entrenar")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    ProfileSwitcherMenu(store: store)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    HStack(spacing: 10) {
                        Button {
                            showSuggestionsSheet = true
                        } label: {
                            ZStack(alignment: .topTrailing) {
                                Image(systemName: "lightbulb.fill")
                                    .font(.subheadline)
                                    .foregroundStyle(AppTheme.accentAmber)
                                if store.pendingSuggestionsCount > 0 {
                                    Circle()
                                        .fill(AppTheme.accentRed)
                                        .frame(width: 7, height: 7)
                                        .offset(x: 3, y: -2)
                                }
                            }
                        }
                        .accessibilityLabel("Caja de sugerencias")

                        Button {
                            showThemeSheet = true
                        } label: {
                            Image(systemName: "paintbrush.fill")
                                .font(.subheadline)
                                .foregroundStyle(AppTheme.accentGreen)
                        }
                        .accessibilityLabel("Personalizar interfaz")
                    }
                }
            }
            .onAppear { seedDraftsForActiveDay(preserveExisting: true) }
            .onChange(of: store.selectedDayId) { _, _ in seedDraftsForActiveDay(preserveExisting: false) }
            .onChange(of: store.activeProfile.id) { _, _ in seedDraftsForActiveDay(preserveExisting: false) }
            .onChange(of: store.sessionDeload) { _, _ in seedDraftsForActiveDay(preserveExisting: false) }
            .onChange(of: store.activeRoutine?.id) { _, _ in seedDraftsForActiveDay(preserveExisting: false) }
            .onReceive(timer) { _ in
                if stopwatchRunning {
                    stopwatchSeconds += 1
                }
                if restRunning {
                    if restSeconds > 0 {
                        restSeconds -= 1
                    } else {
                        restRunning = false
                        store.notify("Descanso terminado · ¡Siguiente serie!")
                    }
                }
            }
            .sheet(item: $swappingExercise) { targetRe in
                if let routine = store.activeRoutine, let day = store.activeDay {
                    ExerciseSwapSheet(
                        store: store,
                        routineId: routine.id,
                        dayId: day.id,
                        routineExercise: targetRe
                    ) {
                        // Solo actualiza las series sugeridas del ejercicio cambiado sin borrar el progreso de los demás
                        reseedSingleExercise(routineExerciseId: targetRe.id)
                    }
                }
            }
            .sheet(isPresented: $showAddExerciseSheet) {
                if let routine = store.activeRoutine, let day = store.activeDay {
                    AddExerciseToDaySheet(
                        store: store,
                        routineId: routine.id,
                        dayId: day.id
                    ) { addedRe in
                        reseedSingleExercise(routineExerciseId: addedRe.id)
                    }
                }
            }
            .sheet(isPresented: $showSuggestionsSheet) {
                SuggestionsBoxSheet(
                    store: store,
                    contextLabel: store.activeDay?.name ?? "Entrenar"
                )
            }
            .sheet(isPresented: $showThemeSheet) {
                ThemeSettingsSheet()
            }
        }
    }

    // MARK: - Strength View (Juice Minimalist Dark Aesthetic)

    @ViewBuilder
    private var strengthContent: some View {
        if let routine = store.activeRoutine, let day = store.activeDay {
            // 1. Juice Day Header
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(day.name)
                        .font(.system(size: 22, weight: .regular))
                        .tracking(-0.5)
                        .foregroundStyle(AppTheme.inkPrimary)
                    HStack(spacing: 6) {
                        Circle()
                            .fill(AppTheme.accentGreen)
                            .frame(width: 6, height: 6)
                        Text("\(routine.name) · \(day.exercises.count) ejercicios · Meta \(targetDurationLabel(day))")
                            .font(.caption)
                            .foregroundStyle(AppTheme.inkSecondary)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 4)
                Button {
                    store.selectedTab = .routines
                } label: {
                    Text("Cambiar →")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(AppTheme.inkRow)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(AppTheme.bgChip)
                        .clipShape(Capsule())
                        .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
                }
            }

            // 2. Day Pills
            daySelector(routine: routine, activeDay: day)

            // 3. Juice Dual Timer + Deload -10% Card
            dualTimerCard(day: day)

            // 4. Optional Cardio Note on the day
            if let cardio = day.cardioNote {
                HStack(spacing: 8) {
                    Image(systemName: "figure.walk")
                        .foregroundStyle(AppTheme.accentVioletLight)
                    Text(cardio)
                        .font(.caption)
                        .foregroundStyle(AppTheme.inkRow)
                    Spacer()
                    Button("Ir a Cardio →") {
                        store.trainMode = .cardio
                    }
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(AppTheme.accentGreen)
                }
                .padding(11)
                .background(AppTheme.accentViolet.opacity(0.14))
                .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 15).stroke(AppTheme.accentViolet.opacity(0.35), lineWidth: 1))
            }

            // 5. Exercises grouped by Section (Juice Cards)
            let exercises = day.exercises
            ForEach(Array(exercises.enumerated()), id: \.element.id) { idx, re in
                let prevSection = idx > 0 ? exercises[idx - 1].section : nil
                if let sec = re.section, !sec.isEmpty, sec != prevSection {
                    HStack(spacing: 8) {
                        Text(sec.uppercased())
                            .font(.system(size: 10, weight: .bold))
                            .tracking(0.8)
                            .foregroundStyle(AppTheme.inkSecondary)
                        Rectangle()
                            .fill(AppTheme.rule)
                            .frame(height: 1)
                    }
                    .padding(.top, idx == 0 ? 2 : 6)
                }

                if re.rehydrateBefore == true {
                    HStack(spacing: 6) {
                        Image(systemName: "drop.fill")
                            .foregroundStyle(AppTheme.accentGreen)
                        Text("REHIDRÁTATE ANTES DE ESTE BLOQUE (AGUA + ELECTROLITOS)")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(AppTheme.accentGreen)
                        Spacer()
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(AppTheme.bgHist)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(AppTheme.bgForest, lineWidth: 1))
                }

                exerciseCard(re, routine: routine, day: day, index: idx, totalCount: exercises.count)
            }

            // 5b. Add exercise to active day
            Button {
                showAddExerciseSheet = true
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "plus.circle.fill")
                    Text("Añadir ejercicio a este día")
                }
                .font(.caption.weight(.bold))
                .foregroundStyle(AppTheme.accentGreen)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(AppTheme.bgHist)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.bgForest, lineWidth: 1))
            }

            // 6. Save Session CTA
            let completedCount = day.exercises.reduce(0) { acc, re in
                acc + (drafts[re.id]?.filter(\.done).count ?? 0)
            }
            Button {
                completeSession(routine: routine, day: day)
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "checkmark.circle.fill")
                    Text(completedCount > 0
                         ? "Finalizar y guardar sesión (\(completedCount) series)"
                         : "Finalizar y guardar sesión")
                }
                .font(.subheadline.weight(.bold))
                .foregroundStyle(AppTheme.inkOnAccent)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 15)
                .background(AppTheme.accentGreen)
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            }
            .padding(.top, 4)
        } else {
            VStack(spacing: 8) {
                Text("Sin rutina activa")
                    .font(.headline)
                    .foregroundStyle(AppTheme.inkPrimary)
                Text("Ve a Rutinas para activar una o generar una nueva.")
                    .font(.caption)
                    .foregroundStyle(AppTheme.inkSecondary)
            }
            .frame(maxWidth: .infinity)
            .darkCard(radius: 25)
        }
    }

    // MARK: - Bevel Compact Strip

    private var bevelBanner: some View {
        let report = store.bevelReport
        let strokeColor: Color = {
            switch report.readinessLevel {
            case .recover: return AppTheme.accentRed
            case .moderate: return AppTheme.accentViolet
            default: return AppTheme.accentGreen
            }
        }()

        return HStack(spacing: 10) {
            BevelRingView(
                pct: report.recoveryPct,
                color: strokeColor,
                title: "",
                subtitle: "",
                size: 42,
                lineWidth: 4.2
            )
            .frame(width: 44)

            VStack(alignment: .leading, spacing: 2) {
                Text(report.readinessLabel)
                    .font(.caption.weight(.bold))
                    .foregroundStyle(AppTheme.inkPrimary)
                Text(report.headline)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.inkSecondary)
                    .lineLimit(2)
            }
            Spacer(minLength: 4)

            if report.suggestDeload && !store.sessionDeload {
                Button("Deload −10%") {
                    store.sessionDeload = true
                    store.notify("Modo Deload −10% activado.")
                }
                .font(.caption2.weight(.bold))
                .foregroundStyle(AppTheme.accentRed)
                .padding(.horizontal, 9)
                .padding(.vertical, 6)
                .background(AppTheme.accentRed.opacity(0.14))
                .clipShape(Capsule())
            } else {
                Button("Coach →") {
                    store.healthSection = .coach
                    store.selectedTab = .health
                }
                .font(.caption2.weight(.semibold))
                .foregroundStyle(AppTheme.inkPrimary)
                .padding(.horizontal, 9)
                .padding(.vertical, 6)
                .background(AppTheme.bgChip)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
            }
        }
        .padding(10)
        .background(report.readinessLevel == .recover ? AppTheme.accentRed.opacity(0.08) : AppTheme.bgCard)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18)
                .stroke(report.readinessLevel == .recover ? AppTheme.accentRed.opacity(0.45) : AppTheme.rule, lineWidth: 1)
        )
    }

    // MARK: - Day Pills & Juice Dual Timer Card

    private func daySelector(routine: Routine, activeDay: RoutineDay) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(routine.days) { day in
                    let isSel = day.id == activeDay.id
                    Button {
                        store.selectedDayId = day.id
                    } label: {
                        Text(day.name)
                            .font(.caption.weight(isSel ? .bold : .regular))
                            .foregroundStyle(isSel ? .black : AppTheme.inkRow)
                            .padding(.horizontal, 13)
                            .padding(.vertical, 8)
                            .background(isSel ? AppTheme.accentGreen : AppTheme.bgChip)
                            .clipShape(Capsule())
                            .overlay(
                                Capsule().stroke(isSel ? AppTheme.accentGreen : AppTheme.rule, lineWidth: 1)
                            )
                    }
                }
            }
        }
    }

    private func dualTimerCard(day: RoutineDay) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                HStack(spacing: 4) {
                    ForEach(TimerMode.allCases) { mode in
                        let active = timerMode == mode
                        Button {
                            timerMode = mode
                        } label: {
                            Text(mode == .stopwatch ? "Sesión (\(targetDurationLabel(day)))" : "Descanso")
                                .font(.caption2.weight(active ? .bold : .medium))
                                .foregroundStyle(active ? AppTheme.inkPrimary : AppTheme.inkSecondary)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .background(active ? AppTheme.bgSurface : Color.clear)
                                .clipShape(Capsule())
                        }
                    }
                }
                .padding(3)
                .background(AppTheme.bgChip)
                .clipShape(Capsule())

                Spacer()

                Button {
                    store.sessionDeload.toggle()
                    store.notify(store.sessionDeload ? "Modo Descarga −10% activado." : "Modo Descarga desactivado.")
                } label: {
                    HStack(spacing: 4) {
                        Text(store.sessionDeload ? "●" : "○")
                        Text("Descarga −10%")
                    }
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(store.sessionDeload ? .white : AppTheme.inkSecondary)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(store.sessionDeload ? AppTheme.accentViolet : AppTheme.bgChip)
                    .clipShape(Capsule())
                    .overlay(Capsule().stroke(store.sessionDeload ? AppTheme.accentVioletLight : AppTheme.rule, lineWidth: 1))
                }
            }

            HStack {
                Text(timerMode == .stopwatch ? formatClock(stopwatchSeconds) : formatClock(restSeconds))
                    .font(.system(size: 28, weight: .bold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(
                        (timerMode == .stopwatch ? stopwatchRunning : restRunning)
                            ? AppTheme.accentGreen
                            : AppTheme.inkPrimary
                    )

                Spacer()

                if timerMode == .rest {
                    HStack(spacing: 5) {
                        ForEach(restPresets, id: \.self) { sec in
                            Button("\(sec)s") {
                                restDefault = sec
                                restSeconds = sec
                                restRunning = true
                            }
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(restDefault == sec ? .black : AppTheme.inkRow)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 5)
                            .background(restDefault == sec ? AppTheme.accentGreen : AppTheme.bgRow)
                            .clipShape(Capsule())
                        }
                    }
                }

                HStack(spacing: 6) {
                    Button {
                        if timerMode == .stopwatch {
                            stopwatchRunning.toggle()
                        } else {
                            if restSeconds == 0 { restSeconds = restDefault }
                            restRunning.toggle()
                        }
                    } label: {
                        Image(systemName: (timerMode == .stopwatch ? stopwatchRunning : restRunning) ? "pause.fill" : "play.fill")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.inkOnAccent)
                            .frame(width: 34, height: 34)
                            .background(AppTheme.accentGreen)
                            .clipShape(Circle())
                    }

                    Button {
                        if timerMode == .stopwatch {
                            stopwatchRunning = false
                            stopwatchSeconds = 0
                        } else {
                            restRunning = false
                            restSeconds = restDefault
                        }
                    } label: {
                        Image(systemName: "arrow.counterclockwise")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.inkSecondary)
                            .frame(width: 34, height: 34)
                            .background(AppTheme.bgSurface)
                            .clipShape(Circle())
                    }
                }
            }
        }
        .darkCard(radius: 22)
    }

    // MARK: - Juice Exercise Card

    private func exerciseCard(
        _ re: RoutineExercise,
        routine: Routine,
        day: RoutineDay,
        index: Int,
        totalCount: Int
    ) -> some View {
        let exObj = store.exercise(byId: re.exerciseId)
        let exName = re.customLabel ?? exObj?.name ?? re.exerciseId
        let rec = store.recommendation(for: re)
        let rows = drafts[re.id] ?? []
        let unitLabel = store.activeProfile.weightUnit.label.uppercased()
        let workingCount = rows.filter { !$0.isWarmup }.count

        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(exName)
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(AppTheme.inkPrimary)

                    HStack(spacing: 6) {
                        Text(re.progression.kind.badge)
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(AppTheme.accentGreen)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 3)
                            .background(AppTheme.bgHist)
                            .clipShape(Capsule())
                            .overlay(Capsule().stroke(AppTheme.bgForest, lineWidth: 1))

                        if let ss = re.supersetGroup, !ss.isEmpty {
                            Text("Superserie \(ss)")
                                .font(.system(size: 10, weight: .bold))
                                .foregroundStyle(AppTheme.accentVioletLight)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(AppTheme.accentViolet.opacity(0.18))
                                .clipShape(Capsule())
                        }

                        Text("\(rec.suggestedSets)×\(rec.minReps)–\(rec.maxReps) · RPE \(String(format: "%.1f", rec.targetRpe))")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                }
                Spacer(minLength: 4)

                HStack(spacing: 4) {
                    if let urlStr = re.videoUrl, let url = URL(string: urlStr) {
                        Link(destination: url) {
                            Image(systemName: "play.rectangle.fill")
                                .font(.caption)
                                .foregroundStyle(AppTheme.accentVioletLight)
                                .frame(width: 28, height: 28)
                                .background(AppTheme.bgChip)
                                .clipShape(Circle())
                                .overlay(Circle().stroke(AppTheme.rule, lineWidth: 1))
                        }
                    }

                    Button {
                        swappingExercise = re
                    } label: {
                        HStack(spacing: 3) {
                            Image(systemName: "arrow.left.arrow.right")
                            Text("Cambiar")
                        }
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(AppTheme.inkRow)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 5)
                        .background(AppTheme.bgChip)
                        .clipShape(Capsule())
                        .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
                    }

                    Menu {
                        if index > 0 {
                            Button {
                                store.moveRoutineExercise(
                                    routineId: routine.id,
                                    dayId: day.id,
                                    routineExerciseId: re.id,
                                    direction: -1
                                )
                            } label: {
                                Label("Subir orden", systemImage: "arrow.up")
                            }
                        }
                        if index < totalCount - 1 {
                            Button {
                                store.moveRoutineExercise(
                                    routineId: routine.id,
                                    dayId: day.id,
                                    routineExerciseId: re.id,
                                    direction: 1
                                )
                            } label: {
                                Label("Bajar orden", systemImage: "arrow.down")
                            }
                        }
                        Button {
                            swappingExercise = re
                        } label: {
                            Label("Cambiar ejercicio", systemImage: "arrow.left.arrow.right")
                        }
                        if totalCount > 1 {
                            Divider()
                            Button(role: .destructive) {
                                store.removeRoutineExercise(
                                    routineId: routine.id,
                                    dayId: day.id,
                                    routineExerciseId: re.id
                                )
                                drafts.removeValue(forKey: re.id)
                            } label: {
                                Label("Quitar del día", systemImage: "trash")
                            }
                        }
                    } label: {
                        Image(systemName: "ellipsis.circle")
                            .font(.subheadline)
                            .foregroundStyle(AppTheme.inkSecondary)
                            .frame(width: 28, height: 28)
                    }
                }
            }

            // Progression guidance pill (Juice #111B15)
            HStack(spacing: 6) {
                Circle()
                    .fill(rec.action == .deload ? AppTheme.accentVioletLight : AppTheme.accentGreen)
                    .frame(width: 6, height: 6)
                Text(rec.reason)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.inkRow)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(AppTheme.bgHist)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(AppTheme.bgForest, lineWidth: 1))

            // Column headers
            HStack(spacing: 5) {
                Text("SET")
                    .frame(width: 26, alignment: .leading)
                Text(unitLabel)
                    .frame(width: 58, alignment: .center)
                Text("REPS")
                    .frame(width: 44, alignment: .center)
                Text("RPE")
                    .frame(width: 50, alignment: .center)
                Text("CAL.")
                    .frame(width: 26, alignment: .center)
                Spacer()
                Text("OK")
                    .frame(width: 46, alignment: .trailing)
            }
            .font(.system(size: 9, weight: .bold))
            .foregroundStyle(AppTheme.inkSecondary)
            .padding(.horizontal, 8)

            // Juice Set Rows (#2A2A2A -> Forest #253129 when checked; Amber tint for Aproximación)
            ForEach(Array(rows.enumerated()), id: \.element.id) { idx, row in
                let labelText = setBadgeLabel(rows: rows, index: idx)
                let canDelete = row.isWarmup || workingCount > 1

                HStack(spacing: 5) {
                    Text(labelText)
                        .font(.system(size: row.isWarmup ? 10 : 12, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(
                            row.isWarmup
                                ? AppTheme.accentAmber
                                : (row.done ? AppTheme.accentGreen : AppTheme.inkSecondary)
                        )
                        .frame(width: 26, alignment: .leading)

                    TextField(
                        store.activeProfile.weightUnit.label,
                        value: bindingForSet(re.id, idx, keyPath: \.weight),
                        format: .number
                    )
                    .keyboardType(.decimalPad)
                    .multilineTextAlignment(.center)
                    .font(.caption.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(AppTheme.inkPrimary)
                    .frame(width: 58)
                    .padding(.vertical, 7)
                    .background(AppTheme.bgCard)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                    TextField(
                        "Reps",
                        value: bindingForSet(re.id, idx, keyPath: \.reps),
                        format: .number
                    )
                    .keyboardType(.numberPad)
                    .multilineTextAlignment(.center)
                    .font(.caption.weight(.bold))
                    .monospacedDigit()
                    .foregroundStyle(AppTheme.inkPrimary)
                    .frame(width: 44)
                    .padding(.vertical, 7)
                    .background(AppTheme.bgCard)
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

                    if row.isWarmup {
                        Text("APROX")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(AppTheme.accentAmber)
                            .frame(width: 50)
                            .padding(.vertical, 7)
                            .background(AppTheme.accentAmber.opacity(0.14))
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    } else {
                        Menu {
                            ForEach(rpeSteps, id: \.self) { step in
                                Button("RPE \(String(format: "%.1f", step))") {
                                    updateSet(re.id, idx) { $0.rpe = step }
                                }
                            }
                        } label: {
                            Text(String(format: "%.1f", row.rpe))
                                .font(.caption.weight(.bold))
                                .monospacedDigit()
                                .foregroundStyle(row.rpe >= 9.5 ? AppTheme.accentAmber : AppTheme.inkPrimary)
                                .frame(width: 50)
                                .padding(.vertical, 7)
                                .background(AppTheme.bgCard)
                                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                    }

                    Button {
                        updateSet(re.id, idx) {
                            $0.quality = ($0.quality == .clean ? .sloppy : .clean)
                        }
                    } label: {
                        Text(row.quality == .clean ? "✓" : "~")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(row.quality == .clean ? AppTheme.accentGreen : AppTheme.accentAmber)
                            .frame(width: 26, height: 28)
                            .background(AppTheme.bgCard)
                            .clipShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
                    }

                    Spacer(minLength: 2)

                    Button {
                        updateSet(re.id, idx) { $0.done.toggle() }
                        if !row.done && !row.isWarmup && re.restSeconds > 0 {
                            restDefault = re.restSeconds
                            restSeconds = re.restSeconds
                        }
                    } label: {
                        Image(systemName: row.done ? "checkmark.circle.fill" : "circle")
                            .font(.title3)
                            .foregroundStyle(
                                row.done
                                    ? (row.isWarmup ? AppTheme.accentAmber : AppTheme.accentGreen)
                                    : AppTheme.inkSecondary
                            )
                    }

                    Button {
                        deleteSet(re.id, at: idx)
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.subheadline)
                            .foregroundStyle(canDelete ? AppTheme.inkSecondary.opacity(0.8) : AppTheme.inkSecondary.opacity(0.25))
                    }
                    .disabled(!canDelete)
                    .accessibilityLabel("Eliminar serie")
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 7)
                .background(
                    row.isWarmup
                        ? AppTheme.accentAmber.opacity(row.done ? 0.16 : 0.08)
                        : (row.done ? AppTheme.bgForest : AppTheme.bgRow)
                )
                .clipShape(RoundedRectangle(cornerRadius: 15, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 15, style: .continuous)
                        .stroke(
                            row.isWarmup
                                ? AppTheme.accentAmber.opacity(0.35)
                                : (row.done ? AppTheme.accentGreen.opacity(0.45) : Color.clear),
                            lineWidth: 1
                        )
                )
            }

            HStack(spacing: 6) {
                Button {
                    addWarmupSet(for: re, rec: rec)
                } label: {
                    Text("+ Aprox.")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(AppTheme.accentAmber)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 5)
                        .background(AppTheme.accentAmber.opacity(0.14))
                        .clipShape(Capsule())
                }

                Button {
                    var list = drafts[re.id] ?? []
                    let lastWorking = list.last(where: { !$0.isWarmup })
                    list.append(
                        DraftSetRow(
                            weight: lastWorking?.weight ?? rec.suggestedWeight ?? 0,
                            reps: lastWorking?.reps ?? re.initialRepsPreset ?? rec.minReps,
                            rpe: rec.targetRpe,
                            quality: .clean,
                            isWarmup: false,
                            done: false
                        )
                    )
                    drafts[re.id] = list
                } label: {
                    Text("+ Serie")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(AppTheme.accentGreen)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(AppTheme.bgHist)
                        .clipShape(Capsule())
                }

                if re.restSeconds > 0 {
                    Button {
                        restDefault = re.restSeconds
                        restSeconds = re.restSeconds
                        timerMode = .rest
                        restRunning = true
                    } label: {
                        Text("⏱ \(re.restSeconds)s")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(AppTheme.inkSecondary)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 5)
                            .background(AppTheme.bgChip)
                            .clipShape(Capsule())
                    }
                }

                Spacer()

                if let alt = re.alternativeProgression {
                    Text(alt)
                        .font(.system(size: 10))
                        .foregroundStyle(AppTheme.accentVioletLight)
                        .lineLimit(1)
                }
            }

            if let notes = re.notes, !notes.isEmpty {
                Text(notes)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.inkSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .darkCard(radius: 25)
    }

    // MARK: - Helpers

    private func setBadgeLabel(rows: [DraftSetRow], index: Int) -> String {
        let row = rows[index]
        if row.isWarmup {
            let wNum = rows[0...index].filter(\.isWarmup).count
            return "A\(wNum)"
        } else {
            let n = rows[0...index].filter { !$0.isWarmup }.count
            return "\(n)"
        }
    }

    private func addWarmupSet(for re: RoutineExercise, rec: ProgressionRecommendation) {
        var list = drafts[re.id] ?? []
        let existingWarmups = list.filter(\.isWarmup).count
        let firstWorkingWeight = list.first(where: { !$0.isWarmup })?.weight ?? rec.suggestedWeight ?? 0
        let step: Double = store.activeProfile.weightUnit == .lb ? 5.0 : 2.5
        let ratio: Double = existingWarmups == 0 ? 0.50 : (existingWarmups == 1 ? 0.75 : 0.85)
        let rawWarmup = firstWorkingWeight * ratio
        let roundedWarmup = rawWarmup > 0 ? max(0, (rawWarmup / step).rounded() * step) : 0
        let warmupReps = existingWarmups == 0 ? 8 : (existingWarmups == 1 ? 5 : 3)
        let warmupRow = DraftSetRow(
            weight: roundedWarmup,
            reps: warmupReps,
            rpe: 6.0,
            quality: .clean,
            isWarmup: true,
            done: false
        )
        // Inserta después de los warmups existentes (antes de las series efectivas)
        list.insert(warmupRow, at: min(existingWarmups, list.count))
        drafts[re.id] = list
    }

    private func deleteSet(_ reId: String, at index: Int) {
        guard var list = drafts[reId], index < list.count else { return }
        let target = list[index]
        if !target.isWarmup && list.filter({ !$0.isWarmup }).count <= 1 {
            return
        }
        list.remove(at: index)
        drafts[reId] = list
    }

    private func targetDurationLabel(_ day: RoutineDay) -> String {
        if let lo = day.targetMinMinutes, let hi = day.targetMaxMinutes {
            return lo == hi ? "\(lo) min" : "\(lo)–\(hi) min"
        }
        return "60–90 min"
    }

    private func buildDefaultRows(for re: RoutineExercise) -> [DraftSetRow] {
        let rec = store.recommendation(for: re)
        var list: [DraftSetRow] = []
        let defaultReps = re.initialRepsPreset ?? rec.minReps
        for i in 0..<max(1, rec.suggestedSets) {
            let w = rec.suggestedPerSetWeights.flatMap { i < $0.count ? $0[i] : $0.last } ?? rec.suggestedWeight ?? 0
            list.append(
                DraftSetRow(
                    weight: w,
                    reps: defaultReps,
                    rpe: rec.targetRpe,
                    quality: .clean,
                    isWarmup: false,
                    done: false
                )
            )
        }
        return list
    }

    private func seedDraftsForActiveDay(preserveExisting: Bool = false) {
        guard let day = store.activeDay else { return }
        var next: [String: [DraftSetRow]] = [:]
        for re in day.exercises {
            if preserveExisting, let existing = drafts[re.id], !existing.isEmpty {
                next[re.id] = existing
            } else {
                next[re.id] = buildDefaultRows(for: re)
            }
        }
        drafts = next
    }

    /// Reemplaza ÚNICAMENTE las series del ejercicio modificado/añadido, conservando el 100% del progreso del resto del día.
    private func reseedSingleExercise(routineExerciseId: String) {
        guard let day = store.activeDay,
              let updatedRe = day.exercises.first(where: { $0.id == routineExerciseId }) else {
            return
        }
        drafts[routineExerciseId] = buildDefaultRows(for: updatedRe)
    }

    private func bindingForSet<T>(_ reId: String, _ idx: Int, keyPath: WritableKeyPath<DraftSetRow, T>) -> Binding<T> {
        Binding(
            get: { drafts[reId]![idx][keyPath: keyPath] },
            set: { newVal in
                guard drafts[reId] != nil, idx < drafts[reId]!.count else { return }
                drafts[reId]![idx][keyPath: keyPath] = newVal
            }
        )
    }

    private func updateSet(_ reId: String, _ idx: Int, mutate: (inout DraftSetRow) -> Void) {
        guard drafts[reId] != nil, idx < drafts[reId]!.count else { return }
        mutate(&drafts[reId]![idx])
    }

    private func completeSession(routine: Routine, day: RoutineDay) {
        let now = Date()
        var logged: [SetLog] = []
        for re in day.exercises {
            let rows = drafts[re.id] ?? []
            var workingIdx = 0
            var warmupIdx = 0
            for row in rows where row.done && row.reps > 0 {
                let setIndex: Int
                if row.isWarmup {
                    warmupIdx += 1
                    setIndex = warmupIdx
                } else {
                    workingIdx += 1
                    setIndex = workingIdx
                }
                logged.append(
                    SetLog(
                        id: "set-\(UUID().uuidString.prefix(8))",
                        routineExerciseId: re.id,
                        exerciseId: re.exerciseId,
                        setIndex: setIndex,
                        type: row.isWarmup ? .warmup : .working,
                        weight: row.weight,
                        bodyweight: nil,
                        addedWeight: nil,
                        reps: row.reps,
                        rpe: row.isWarmup ? nil : row.rpe,
                        repQuality: row.quality,
                        durationSeconds: nil,
                        completedAt: now
                    )
                )
            }
        }
        store.saveWorkoutSession(
            day: day,
            routine: routine,
            sets: logged,
            elapsedSeconds: stopwatchSeconds > 0 ? stopwatchSeconds : nil
        )
        stopwatchRunning = false
        stopwatchSeconds = 0
        seedDraftsForActiveDay(preserveExisting: false)
    }

    private func formatClock(_ sec: Int) -> String {
        let h = sec / 3600
        let m = (sec % 3600) / 60
        let s = sec % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%02d:%02d", m, s)
    }
}
