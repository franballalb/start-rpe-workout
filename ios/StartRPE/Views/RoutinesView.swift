import SwiftUI

struct RoutinesView: View {
    @Bindable var store: AppStore
    @State private var showGenerator = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    Button {
                        showGenerator = true
                    } label: {
                        HStack {
                            Image(systemName: "sparkles")
                            Text("Generar Nueva Rutina")
                        }
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(.black)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(AppTheme.accentGreen)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        Text("Rutinas de \(store.activeProfile.name) (\(store.profileRoutines.count))")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)

                        ForEach(store.profileRoutines) { routine in
                            VStack(alignment: .leading, spacing: 6) {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        HStack(spacing: 6) {
                                            Text(routine.name)
                                                .font(.subheadline.weight(.bold))
                                                .foregroundStyle(AppTheme.inkPrimary)
                                            if routine.active {
                                                Text("ACTIVA")
                                                    .font(.system(size: 9, weight: .bold))
                                                    .foregroundStyle(.black)
                                                    .padding(.horizontal, 6)
                                                    .padding(.vertical, 2)
                                                    .background(AppTheme.accentGreen)
                                                    .clipShape(Capsule())
                                            }
                                        }
                                        Text("\(routine.days.count) días · \(routine.scheduleNote ?? routine.description ?? "")")
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.inkSecondary)
                                    }
                                    Spacer()
                                    if !routine.active {
                                        Button("Activar") {
                                            store.setActiveRoutine(routine.id)
                                            store.selectedTab = .train
                                        }
                                        .font(.caption2.weight(.bold))
                                        .foregroundStyle(AppTheme.accentGreen)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 6)
                                        .background(AppTheme.bgHist)
                                        .clipShape(Capsule())
                                    }
                                }
                            }
                            .padding(12)
                            .background(routine.active ? AppTheme.bgHist : AppTheme.bgChip)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 16)
                                    .stroke(routine.active ? AppTheme.accentGreen : AppTheme.rule, lineWidth: 1)
                            )
                        }
                    }
                    .darkCard()
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .background(AppTheme.bgScreen)
            .navigationTitle("Rutinas")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    ProfileSwitcherMenu(store: store)
                }
            }
            .sheet(isPresented: $showGenerator) {
                GenerateRoutineSheet(store: store)
            }
        }
    }
}

struct GenerateRoutineSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: AppStore

    @State private var daysPerWeek: Int = 4
    @State private var duration: RoutineDurationOption = .medium
    @State private var equipment: Set<Equipment> = Set(Equipment.allCases)
    @State private var focuses: Set<MuscleFocusOption> = []
    @State private var seed: Int = 0
    @State private var customName: String = ""
    @State private var preview: Routine?

    var body: some View {
        NavigationStack {
            Form {
                if let preview {
                    Section("Vista previa: \(preview.name)") {
                        ForEach(preview.days) { day in
                            VStack(alignment: .leading, spacing: 4) {
                                Text(day.name).font(.subheadline.weight(.bold))
                                ForEach(day.exercises) { ex in
                                    Text("• \(store.exercise(byId: ex.exerciseId)?.name ?? ex.exerciseId) (\(ex.progression.minSets)×\(ex.progression.minReps)–\(ex.progression.maxReps))")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                if let cardio = day.cardioNote {
                                    Text(cardio)
                                        .font(.caption2)
                                        .foregroundStyle(AppTheme.accentVioletLight)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                    Section {
                        Button("↻ Otra variación") {
                            seed += 1
                            generatePreview()
                        }
                        Button("Guardar y activar en \(store.activeProfile.name)") {
                            store.saveGeneratedRoutine(preview)
                            store.selectedTab = .train
                            dismiss()
                        }
                        .foregroundStyle(AppTheme.accentGreen)
                    }
                } else {
                    Section("1. ¿Cuántos días por semana?") {
                        Picker("Días", selection: $daysPerWeek) {
                            ForEach(2...6, id: \.self) { d in
                                Text("\(d) días").tag(d)
                            }
                        }
                        .pickerStyle(.segmented)
                    }
                    Section("2. ¿Tiempo disponible?") {
                        Picker("Duración", selection: $duration) {
                            ForEach(RoutineDurationOption.allCases) { opt in
                                Text(opt.label).tag(opt)
                            }
                        }
                        .pickerStyle(.segmented)
                    }
                    Section("3. Equipo disponible") {
                        ForEach(Equipment.allCases) { eq in
                            Toggle(eq.displayName, isOn: Binding(
                                get: { equipment.contains(eq) },
                                set: { isOn in
                                    if isOn { equipment.insert(eq) }
                                    else if equipment.count > 1 { equipment.remove(eq) }
                                }
                            ))
                        }
                    }
                    Section("4. Enfoque muscular") {
                        ForEach(MuscleFocusOption.allCases) { f in
                            Toggle(f.label, isOn: Binding(
                                get: { focuses.contains(f) },
                                set: { isOn in
                                    if isOn { focuses.insert(f) }
                                    else { focuses.remove(f) }
                                }
                            ))
                        }
                    }
                    Section("Nombre opcional") {
                        TextField("Automático según tus respuestas", text: $customName)
                    }
                    Section {
                        Button("Generar vista previa") {
                            generatePreview()
                        }
                        .foregroundStyle(AppTheme.accentGreen)
                    }
                }
            }
            .navigationTitle("Generar Rutina")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                }
            }
        }
    }

    private func generatePreview() {
        preview = RoutineGeneratorEngine.generate(
            profileId: store.activeProfile.id,
            daysPerWeek: daysPerWeek,
            duration: duration,
            equipment: equipment,
            focuses: focuses,
            variationSeed: seed,
            customName: customName,
            catalog: store.db.exercises
        )
    }
}
