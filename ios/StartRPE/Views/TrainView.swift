import Combine
import SwiftUI

struct DraftSetRow: Identifiable {
    let id = UUID()
    var weight: Double
    var reps: Int
    var rpe: Double
    var quality: RepQuality
    var done: Bool
}

struct TrainView: View {
    @Bindable var store: AppStore
    @State private var drafts: [String: [DraftSetRow]] = [:]
    @State private var stopwatchSeconds: Int = 0
    @State private var stopwatchRunning: Bool = false

    private let timer = Timer.publish(every: 1, on: .main, in: .common).autoconnect()
    private let rpeSteps: [Double] = [6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5, 10.0]

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    bevelBanner

                    if let routine = store.activeRoutine, let day = store.activeDay {
                        daySelector(routine: routine, activeDay: day)
                        sessionToolsRow(day: day)

                        if let cardio = day.cardioNote {
                            HStack(spacing: 8) {
                                Image(systemName: "figure.walk")
                                    .foregroundStyle(AppTheme.accentVioletLight)
                                Text(cardio)
                                    .font(.caption)
                                    .foregroundStyle(AppTheme.inkRow)
                                Spacer()
                            }
                            .padding(11)
                            .background(AppTheme.accentViolet.opacity(0.14))
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }

                        ForEach(day.exercises) { re in
                            exerciseCard(re)
                        }

                        Button {
                            completeSession(routine: routine, day: day)
                        } label: {
                            Text("Finalizar y guardar sesión")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(.black)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 14)
                                .background(AppTheme.accentGreen)
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        }
                        .padding(.top, 4)
                    } else {
                        VStack(spacing: 8) {
                            Text("Sin rutina activa")
                                .font(.headline)
                            Text("Ve a Rutinas para activar una o generar una nueva.")
                                .font(.caption)
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                        .darkCard()
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .background(AppTheme.bgScreen)
            .navigationTitle(store.activeDay?.name ?? "Entrenar")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    ProfileSwitcherMenu(store: store)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        store.selectedTab = .routines
                    } label: {
                        Text("Rutinas")
                            .font(.caption.weight(.semibold))
                    }
                }
            }
            .onAppear { seedDraftsForActiveDay() }
            .onChange(of: store.selectedDayId) { _, _ in seedDraftsForActiveDay() }
            .onChange(of: store.activeProfile.id) { _, _ in seedDraftsForActiveDay() }
            .onChange(of: store.sessionDeload) { _, _ in seedDraftsForActiveDay() }
            .onReceive(timer) { _ in
                if stopwatchRunning {
                    stopwatchSeconds += 1
                }
            }
        }
    }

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
                size: 44,
                lineWidth: 4.5
            )
            .frame(width: 46)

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
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(isSel ? AppTheme.accentGreen : AppTheme.bgChip)
                            .clipShape(Capsule())
                    }
                }
            }
        }
    }

    private func sessionToolsRow(day: RoutineDay) -> some View {
        HStack(spacing: 8) {
            Button {
                stopwatchRunning.toggle()
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: stopwatchRunning ? "pause.fill" : "play.fill")
                    Text(formatClock(stopwatchSeconds))
                        .monospacedDigit()
                }
                .font(.caption.weight(.bold))
                .foregroundStyle(stopwatchRunning ? AppTheme.accentGreen : AppTheme.inkPrimary)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(AppTheme.bgCard)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
            }

            if stopwatchSeconds > 0 {
                Button("00:00") {
                    stopwatchRunning = false
                    stopwatchSeconds = 0
                }
                .font(.caption2)
                .foregroundStyle(AppTheme.inkSecondary)
            }

            Spacer()

            Button {
                store.sessionDeload.toggle()
            } label: {
                Text(store.sessionDeload ? "✓ Deload −10%" : "Deload −10%")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(store.sessionDeload ? .white : AppTheme.inkSecondary)
                    .padding(.horizontal, 11)
                    .padding(.vertical, 8)
                    .background(store.sessionDeload ? AppTheme.accentViolet : AppTheme.bgCard)
                    .clipShape(Capsule())
                    .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
            }
        }
    }

    private func exerciseCard(_ re: RoutineExercise) -> some View {
        let exName = re.customLabel ?? store.exercise(byId: re.exerciseId)?.name ?? re.exerciseId
        let rec = store.recommendation(for: re)
        let rows = drafts[re.id] ?? []

        return VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(exName)
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)
                    HStack(spacing: 6) {
                        Text(re.progression.kind.badge)
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(AppTheme.accentGreen)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(AppTheme.bgHist)
                            .clipShape(Capsule())
                        if let ss = re.supersetGroup {
                            Text("Superserie \(ss)")
                                .font(.system(size: 10, weight: .bold))
                                .foregroundStyle(AppTheme.accentVioletLight)
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2)
                                .background(AppTheme.accentViolet.opacity(0.18))
                                .clipShape(Capsule())
                        }
                        Text("\(rec.suggestedSets)×\(rec.minReps)–\(rec.maxReps) · RPE \(String(format: "%.1f", rec.targetRpe))")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                }
                Spacer()
            }

            Text(rec.reason)
                .font(.caption2)
                .foregroundStyle(AppTheme.inkRow)
                .padding(8)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.bgHist)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))

            ForEach(Array(rows.enumerated()), id: \.element.id) { idx, row in
                HStack(spacing: 6) {
                    Text("S\(idx + 1)")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(AppTheme.inkSecondary)
                        .frame(width: 22)

                    TextField(
                        store.activeProfile.weightUnit.label,
                        value: bindingForSet(re.id, idx, keyPath: \.weight),
                        format: .number
                    )
                    .keyboardType(.decimalPad)
                    .multilineTextAlignment(.center)
                    .font(.caption.weight(.bold))
                    .frame(width: 58)
                    .padding(.vertical, 6)
                    .background(AppTheme.bgSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 8))

                    TextField(
                        "Reps",
                        value: bindingForSet(re.id, idx, keyPath: \.reps),
                        format: .number
                    )
                    .keyboardType(.numberPad)
                    .multilineTextAlignment(.center)
                    .font(.caption.weight(.bold))
                    .frame(width: 46)
                    .padding(.vertical, 6)
                    .background(AppTheme.bgSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 8))

                    Menu {
                        ForEach(rpeSteps, id: \.self) { step in
                            Button("RPE \(String(format: "%.1f", step))") {
                                updateSet(re.id, idx) { $0.rpe = step }
                            }
                        }
                    } label: {
                        Text("RPE \(String(format: "%.1f", row.rpe))")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(AppTheme.inkPrimary)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 6)
                            .background(AppTheme.bgSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                    }

                    Button {
                        updateSet(re.id, idx) {
                            $0.quality = ($0.quality == .clean ? .sloppy : .clean)
                        }
                    } label: {
                        Text(row.quality == .clean ? "✓" : "~")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(row.quality == .clean ? AppTheme.accentGreen : AppTheme.accentAmber)
                            .frame(width: 26, height: 28)
                            .background(AppTheme.bgSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                    }

                    Spacer()

                    Button {
                        updateSet(re.id, idx) { $0.done.toggle() }
                    } label: {
                        Image(systemName: row.done ? "checkmark.circle.fill" : "circle")
                            .font(.title3)
                            .foregroundStyle(row.done ? AppTheme.accentGreen : AppTheme.inkSecondary)
                    }
                }
                .padding(.vertical, 3)
            }

            HStack {
                Button("+ Serie") {
                    var list = drafts[re.id] ?? []
                    let last = list.last
                    list.append(
                        DraftSetRow(
                            weight: last?.weight ?? rec.suggestedWeight ?? 0,
                            reps: last?.reps ?? rec.minReps,
                            rpe: rec.targetRpe,
                            quality: .clean,
                            done: false
                        )
                    )
                    drafts[re.id] = list
                }
                .font(.caption2.weight(.semibold))
                .foregroundStyle(AppTheme.accentGreen)

                Spacer()

                if let notes = re.notes {
                    Text(notes)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.inkSecondary)
                        .lineLimit(1)
                }
            }
        }
        .darkCard(radius: 20)
    }

    private func seedDraftsForActiveDay() {
        guard let day = store.activeDay else { return }
        var next: [String: [DraftSetRow]] = [:]
        for re in day.exercises {
            let rec = store.recommendation(for: re)
            var list: [DraftSetRow] = []
            for i in 0..<max(1, rec.suggestedSets) {
                let w = rec.suggestedPerSetWeights.flatMap { i < $0.count ? $0[i] : $0.last } ?? rec.suggestedWeight ?? 0
                list.append(
                    DraftSetRow(
                        weight: w,
                        reps: rec.minReps,
                        rpe: rec.targetRpe,
                        quality: .clean,
                        done: false
                    )
                )
            }
            next[re.id] = list
        }
        drafts = next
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
            for (idx, row) in rows.enumerated() where row.done && row.reps > 0 {
                logged.append(
                    SetLog(
                        id: "set-\(UUID().uuidString.prefix(8))",
                        routineExerciseId: re.id,
                        exerciseId: re.exerciseId,
                        setIndex: idx + 1,
                        type: .working,
                        weight: row.weight,
                        bodyweight: nil,
                        addedWeight: nil,
                        reps: row.reps,
                        rpe: row.rpe,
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
        seedDraftsForActiveDay()
    }

    private func formatClock(_ sec: Int) -> String {
        let m = sec / 60
        let s = sec % 60
        return String(format: "%02d:%02d", m, s)
    }
}
