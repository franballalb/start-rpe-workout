import Combine
import SwiftUI

struct CardioTrainPanel: View {
    @Bindable var store: AppStore

    @State private var selectedRoutineId: String = ""
    @State private var showAddRoutine = false
    @State private var timerSeconds: Int = 0
    @State private var timerRunning: Bool = false

    @State private var durationText: String = "35"
    @State private var caloriesText: String = ""
    @State private var avgHrText: String = ""
    @State private var maxHrText: String = ""
    @State private var distanceText: String = ""
    @State private var rpeValue: Double = 7.0
    @State private var notesText: String = ""

    private let ticker = Timer.publish(every: 1, on: .main, in: .common).autoconnect()
    private let rpeOptions: [Double] = [5.5, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5]

    private var activeCardioRoutine: CardioRoutine? {
        store.profileCardioRoutines.first { $0.id == selectedRoutineId }
            ?? store.profileCardioRoutines.first
    }

    var body: some View {
        VStack(spacing: 14) {
            // Header estilo Juice
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(activeCardioRoutine?.name ?? "Cardio & Zona 2")
                        .font(.system(size: 22, weight: .regular))
                        .foregroundStyle(AppTheme.inkPrimary)
                    HStack(spacing: 6) {
                        Circle()
                            .fill(AppTheme.accentGreen)
                            .frame(width: 6, height: 6)
                        if let r = activeCardioRoutine {
                            Text("\(r.activity.displayName) · Meta \(r.targetMinutes) min\(r.targetHrLabel.map { " · \($0)" } ?? "")")
                                .font(.caption)
                                .foregroundStyle(AppTheme.inkSecondary)
                        } else {
                            Text("Crea o selecciona una rutina de cardio")
                                .font(.caption)
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                    }
                }
                Spacer()
                Button {
                    showAddRoutine = true
                } label: {
                    Text("+ Rutina")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(AppTheme.accentGreen)
                        .padding(.horizontal, 11)
                        .padding(.vertical, 6)
                        .background(AppTheme.bgHist)
                        .clipShape(Capsule())
                        .overlay(Capsule().stroke(AppTheme.bgForest, lineWidth: 1))
                }
            }

            // Selector horizontal de rutinas de cardio
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(store.profileCardioRoutines) { routine in
                        let isSel = routine.id == activeCardioRoutine?.id
                        Button {
                            selectedRoutineId = routine.id
                            applyPreset(routine)
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: routine.activity.systemImage)
                                    .font(.caption2)
                                Text(routine.name)
                            }
                            .font(.caption.weight(isSel ? .bold : .regular))
                            .foregroundStyle(isSel ? .black : AppTheme.inkRow)
                            .padding(.horizontal, 12)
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

            // Tarjeta activa de sesión de cardio + cronómetro
            if let routine = activeCardioRoutine {
                VStack(alignment: .leading, spacing: 12) {
                    if let intensity = routine.intensityNote, !intensity.isEmpty {
                        HStack(spacing: 8) {
                            Image(systemName: routine.activity.systemImage)
                                .foregroundStyle(AppTheme.accentGreen)
                            Text(intensity)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Spacer()
                        }
                        .padding(10)
                        .background(AppTheme.bgHist)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 12).stroke(AppTheme.bgForest, lineWidth: 1))
                    }

                    if let notes = routine.notes, !notes.isEmpty {
                        Text(notes)
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)
                    }

                    // Cronómetro en vivo
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("CRONÓMETRO CARDIO")
                                .font(.system(size: 9, weight: .bold))
                                .foregroundStyle(AppTheme.inkSecondary)
                            Text(formatClock(timerSeconds))
                                .font(.system(size: 28, weight: .bold, design: .rounded))
                                .monospacedDigit()
                                .foregroundStyle(timerRunning ? AppTheme.accentGreen : AppTheme.inkPrimary)
                        }
                        Spacer()
                        HStack(spacing: 8) {
                            Button {
                                timerRunning.toggle()
                                if !timerRunning && timerSeconds >= 60 {
                                    durationText = "\(max(1, Int((Double(timerSeconds) / 60.0).rounded())))"
                                }
                            } label: {
                                Label(timerRunning ? "Pausa" : "Iniciar", systemImage: timerRunning ? "pause.fill" : "play.fill")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(.black)
                                    .padding(.horizontal, 14)
                                    .padding(.vertical, 9)
                                    .background(AppTheme.accentGreen)
                                    .clipShape(Capsule())
                            }
                            if timerSeconds > 0 {
                                Button {
                                    timerRunning = false
                                    timerSeconds = 0
                                } label: {
                                    Image(systemName: "arrow.counterclockwise")
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(AppTheme.inkSecondary)
                                        .padding(9)
                                        .background(AppTheme.bgSurface)
                                        .clipShape(Circle())
                                }
                            }
                        }
                    }
                    .padding(12)
                    .background(AppTheme.bgChip)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))

                    // Campos de registro rápido
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        cardioInputBox(label: "DURACIÓN (MIN)", placeholder: "\(routine.targetMinutes)", text: $durationText, decimal: false)
                        cardioInputBox(label: "CALORÍAS (KCAL)", placeholder: "ej. 320", text: $caloriesText, decimal: false)
                        cardioInputBox(label: "FC PROMEDIO (BPM)", placeholder: routine.targetHrLabel ?? "ej. 132", text: $avgHrText, decimal: false)
                        cardioInputBox(label: "DISTANCIA (KM)", placeholder: "opcional", text: $distanceText, decimal: true)
                    }

                    HStack {
                        Menu {
                            ForEach(rpeOptions, id: \.self) { step in
                                Button("RPE \(String(format: "%.1f", step))") {
                                    rpeValue = step
                                }
                            }
                        } label: {
                            HStack(spacing: 6) {
                                Text("Esfuerzo percibido:")
                                    .foregroundStyle(AppTheme.inkSecondary)
                                Text("RPE \(String(format: "%.1f", rpeValue))")
                                    .fontWeight(.bold)
                                    .foregroundStyle(AppTheme.inkPrimary)
                            }
                            .font(.caption)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .background(AppTheme.bgRow)
                            .clipShape(Capsule())
                        }
                        Spacer()
                        if let hr = Int(avgHrText), hr >= 110, hr <= 142 {
                            Text("✓ Zona 2 óptima")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(AppTheme.accentGreen)
                                .padding(.horizontal, 9)
                                .padding(.vertical, 5)
                                .background(AppTheme.bgHist)
                                .clipShape(Capsule())
                        }
                    }

                    TextField("Notas (inclinación, ritmo, sensaciones...)", text: $notesText)
                        .font(.caption)
                        .padding(10)
                        .background(AppTheme.bgRow)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

                    Button {
                        saveCurrentCardio(routine: routine)
                    } label: {
                        Text("Guardar sesión de cardio")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(.black)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 13)
                            .background(AppTheme.accentGreen)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                }
                .darkCard(radius: 25)
            }

            // Importar cardio directo desde Apple Watch (1 toque)
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Cargar desde Apple Watch")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)
                        Text("Convierte cualquier cardio de tu Apple Watch en sesión registrada")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)
                    }
                    Spacer()
                    Button {
                        Task { await store.syncHealthKit() }
                    } label: {
                        Text(store.isSyncingHealthKit ? "..." : "↻ Salud")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(AppTheme.accentGreen)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(AppTheme.bgHist)
                            .clipShape(Capsule())
                    }
                    .disabled(store.isSyncingHealthKit)
                }

                let recentWatch = Array(store.profileWatchWorkouts.prefix(5))
                if recentWatch.isEmpty {
                    Text("Toca “↻ Salud” para traer tus caminatas, carreras, bici o escaladora del Apple Watch.")
                        .font(.caption)
                        .foregroundStyle(AppTheme.inkSecondary)
                } else {
                    ForEach(recentWatch) { w in
                        let alreadyLoaded = store.profileCardioSessions.contains { $0.linkedWatchWorkoutId == w.id }
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(w.spanishActivityLabel)
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(AppTheme.inkPrimary)
                                Text("\(DateKeyFormatter.shortDate(w.startedAt)) · \(max(1, w.durationSeconds / 60)) min\(w.avgHeartRate.map { " · ♥ \($0) bpm" } ?? "")\(w.activeCalories.map { " · \($0) kcal" } ?? "")")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkSecondary)
                            }
                            Spacer()
                            if alreadyLoaded {
                                Text("✓ Cargado")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(AppTheme.accentGreen)
                            } else {
                                Button("Cargar") {
                                    store.importWatchWorkoutAsCardio(w)
                                }
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(.black)
                                .padding(.horizontal, 11)
                                .padding(.vertical, 6)
                                .background(AppTheme.accentGreen)
                                .clipShape(Capsule())
                            }
                        }
                        .padding(10)
                        .background(AppTheme.bgChip)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
            }
            .darkCard(radius: 22)
        }
        .onAppear {
            if let first = activeCardioRoutine {
                selectedRoutineId = first.id
                applyPreset(first)
            }
        }
        .onChange(of: store.activeProfile.id) { _, _ in
            if let first = store.profileCardioRoutines.first {
                selectedRoutineId = first.id
                applyPreset(first)
            }
        }
        .onReceive(ticker) { _ in
            if timerRunning {
                timerSeconds += 1
            }
        }
        .sheet(isPresented: $showAddRoutine) {
            AddCardioRoutineSheet(profileId: store.activeProfile.id) { created in
                store.saveCardioRoutine(created)
                selectedRoutineId = created.id
                applyPreset(created)
            }
        }
    }

    private func cardioInputBox(label: String, placeholder: String, text: Binding<String>, decimal: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(label)
                .font(.system(size: 9, weight: .bold))
                .foregroundStyle(AppTheme.inkSecondary)
            TextField(placeholder, text: text)
                .keyboardType(decimal ? .decimalPad : .numberPad)
                .font(.subheadline.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(AppTheme.inkPrimary)
        }
        .padding(10)
        .background(AppTheme.bgRow)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func applyPreset(_ routine: CardioRoutine) {
        durationText = "\(routine.targetMinutes)"
        caloriesText = ""
        avgHrText = ""
        maxHrText = ""
        distanceText = ""
        notesText = ""
        timerRunning = false
        timerSeconds = 0
    }

    private func saveCurrentCardio(routine: CardioRoutine) {
        let minsFromClock = timerSeconds >= 60 ? Int((Double(timerSeconds) / 60.0).rounded()) : nil
        let mins = Int(durationText.trimmingCharacters(in: .whitespaces)) ?? minsFromClock ?? routine.targetMinutes
        let session = CardioSession(
            id: "cardio-\(UUID().uuidString.prefix(8))",
            profileId: store.activeProfile.id,
            cardioRoutineId: routine.id,
            title: routine.name,
            activity: routine.activity,
            startedAt: Date(),
            durationMinutes: max(1, mins),
            calories: Int(caloriesText.trimmingCharacters(in: .whitespaces)),
            avgHeartRate: Int(avgHrText.trimmingCharacters(in: .whitespaces)),
            maxHeartRate: Int(maxHrText.trimmingCharacters(in: .whitespaces)),
            distanceKm: Double(distanceText.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")),
            rpe: rpeValue,
            notes: notesText.trimmingCharacters(in: .whitespaces).isEmpty ? nil : notesText,
            linkedWatchWorkoutId: nil
        )
        store.saveCardioSession(session)
        applyPreset(routine)
    }

    private func formatClock(_ sec: Int) -> String {
        let h = sec / 3600
        let m = (sec % 3600) / 60
        let s = sec % 60
        return h > 0 ? String(format: "%d:%02d:%02d", h, m, s) : String(format: "%02d:%02d", m, s)
    }
}

struct AddCardioRoutineSheet: View {
    @Environment(\.dismiss) private var dismiss
    let profileId: String
    let onSave: (CardioRoutine) -> Void

    @State private var name: String = ""
    @State private var activity: CardioActivityKind = .zone2Walk
    @State private var targetMinutes: Int = 35
    @State private var hrMinText: String = "115"
    @State private var hrMaxText: String = "140"
    @State private var intensityNote: String = ""
    @State private var notes: String = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Rutina de Cardio") {
                    TextField("Nombre (ej. Caminata 12% post-pesas)", text: $name)
                    Picker("Actividad", selection: $activity) {
                        ForEach(CardioActivityKind.allCases) { kind in
                            Label(kind.displayName, systemImage: kind.systemImage).tag(kind)
                        }
                    }
                    Stepper("Meta: \(targetMinutes) min", value: $targetMinutes, in: 5...180, step: 5)
                }

                Section("Zona de Frecuencia Cardiaca (Opcional)") {
                    TextField("FC mínima objetivo (bpm)", text: $hrMinText)
                        .keyboardType(.numberPad)
                    TextField("FC máxima objetivo (bpm)", text: $hrMaxText)
                        .keyboardType(.numberPad)
                }

                Section("Detalles / Intensidad") {
                    TextField("Ej. Inclinación 10% · 4.8 km/h o Nivel 7", text: $intensityNote)
                    TextField("Notas adicionales", text: $notes)
                }
            }
            .navigationTitle("Nueva Rutina de Cardio")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Guardar") {
                        let resolvedName = name.trimmingCharacters(in: .whitespaces).isEmpty
                            ? "\(activity.displayName) \(targetMinutes) min"
                            : name.trimmingCharacters(in: .whitespaces)
                        let routine = CardioRoutine(
                            id: "cardio-custom-\(UUID().uuidString.prefix(8))",
                            profileId: profileId,
                            name: resolvedName,
                            activity: activity,
                            targetMinutes: targetMinutes,
                            targetHrMin: Int(hrMinText.trimmingCharacters(in: .whitespaces)),
                            targetHrMax: Int(hrMaxText.trimmingCharacters(in: .whitespaces)),
                            intensityNote: intensityNote.trimmingCharacters(in: .whitespaces).isEmpty ? nil : intensityNote,
                            notes: notes.trimmingCharacters(in: .whitespaces).isEmpty ? nil : notes,
                            createdAt: Date()
                        )
                        onSave(routine)
                        dismiss()
                    }
                    .fontWeight(.bold)
                }
            }
        }
    }
}
