import SwiftUI
import UniformTypeIdentifiers

struct RoutineSwapTarget: Identifiable {
    let routineId: String
    let dayId: String
    let routineExercise: RoutineExercise
    var id: String { "\(routineId)-\(dayId)-\(routineExercise.id)" }
}

struct RoutinesView: View {
    @Bindable var store: AppStore
    @State private var showGenerator = false
    @State private var showAddCardio = false
    @State private var showBackupImporter = false
    @State private var expandedRoutineId: String?
    @State private var swapTarget: RoutineSwapTarget?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    HStack(spacing: 8) {
                        Button {
                            showGenerator = true
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "sparkles")
                                Text("Generar Rutina")
                            }
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(.black)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 13)
                            .background(AppTheme.accentGreen)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                        }

                        Button {
                            showAddCardio = true
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "figure.walk")
                                Text("+ Cardio")
                            }
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 13)
                            .background(AppTheme.bgCard)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
                        }
                    }

                    // Rutinas de Fuerza
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Rutinas de Fuerza · \(store.activeProfile.name) (\(store.profileRoutines.count))")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)

                        ForEach(store.profileRoutines) { routine in
                            let totalExercises = routine.days.reduce(0) { $0 + $1.exercises.count }
                            let isExpanded = expandedRoutineId == routine.id
                            VStack(alignment: .leading, spacing: 8) {
                                HStack {
                                    VStack(alignment: .leading, spacing: 3) {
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
                                        Text("\(routine.days.count) días · \(totalExercises) ejercicios · \(routine.scheduleNote ?? routine.description ?? "")")
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.inkSecondary)
                                            .lineLimit(2)
                                    }
                                    Spacer()
                                    HStack(spacing: 6) {
                                        Button(isExpanded ? "Ocultar" : "Ejercicios") {
                                            expandedRoutineId = isExpanded ? nil : routine.id
                                        }
                                        .font(.caption2.weight(.semibold))
                                        .foregroundStyle(AppTheme.inkRow)
                                        .padding(.horizontal, 9)
                                        .padding(.vertical, 6)
                                        .background(AppTheme.bgSurface)
                                        .clipShape(Capsule())

                                        if !routine.active {
                                            Button("Activar") {
                                                store.setActiveRoutine(routine.id)
                                                store.trainMode = .strength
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

                                if isExpanded {
                                    Divider().overlay(AppTheme.rule)
                                    VStack(alignment: .leading, spacing: 10) {
                                        ForEach(routine.days) { day in
                                            VStack(alignment: .leading, spacing: 5) {
                                                Text(day.name.uppercased())
                                                    .font(.system(size: 10, weight: .bold))
                                                    .foregroundStyle(AppTheme.accentGreen)
                                                ForEach(day.exercises) { re in
                                                    HStack {
                                                        VStack(alignment: .leading, spacing: 1) {
                                                            Text(re.customLabel ?? store.exercise(byId: re.exerciseId)?.name ?? re.exerciseId)
                                                                .font(.caption.weight(.medium))
                                                                .foregroundStyle(AppTheme.inkPrimary)
                                                            Text("\(re.progression.minSets)×\(re.progression.minReps)–\(re.progression.maxReps) · \(re.progression.kind.badge)")
                                                                .font(.system(size: 10))
                                                                .foregroundStyle(AppTheme.inkSecondary)
                                                        }
                                                        Spacer()
                                                        Button {
                                                            swapTarget = RoutineSwapTarget(
                                                                routineId: routine.id,
                                                                dayId: day.id,
                                                                routineExercise: re
                                                            )
                                                        } label: {
                                                            HStack(spacing: 3) {
                                                                Image(systemName: "arrow.left.arrow.right")
                                                                Text("Cambiar")
                                                            }
                                                            .font(.system(size: 10, weight: .semibold))
                                                            .foregroundStyle(AppTheme.accentVioletLight)
                                                            .padding(.horizontal, 8)
                                                            .padding(.vertical, 4)
                                                            .background(AppTheme.bgSurface)
                                                            .clipShape(Capsule())
                                                        }
                                                    }
                                                    .padding(.vertical, 3)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            .padding(12)
                            .background(routine.active ? AppTheme.bgHist : AppTheme.bgChip)
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                            .overlay(
                                RoundedRectangle(cornerRadius: 18)
                                    .stroke(routine.active ? AppTheme.accentGreen : AppTheme.rule, lineWidth: 1)
                            )
                        }
                    }
                    .darkCard(radius: 25)

                    // Rutinas de Cardio
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("Rutinas de Cardio (\(store.profileCardioRoutines.count))")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Spacer()
                            Button("Entrenar Cardio →") {
                                store.trainMode = .cardio
                                store.selectedTab = .train
                            }
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(AppTheme.accentGreen)
                        }

                        ForEach(store.profileCardioRoutines) { cardio in
                            HStack(spacing: 10) {
                                Image(systemName: cardio.activity.systemImage)
                                    .font(.title3)
                                    .foregroundStyle(AppTheme.accentGreen)
                                    .frame(width: 32)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(cardio.name)
                                        .font(.caption.weight(.bold))
                                        .foregroundStyle(AppTheme.inkPrimary)
                                    Text("\(cardio.targetMinutes) min\(cardio.targetHrLabel.map { " · \($0)" } ?? "")\(cardio.intensityNote.map { " · \($0)" } ?? "")")
                                        .font(.caption2)
                                        .foregroundStyle(AppTheme.inkSecondary)
                                        .lineLimit(2)
                                }
                                Spacer()
                                Button {
                                    store.trainMode = .cardio
                                    store.selectedTab = .train
                                } label: {
                                    Text("Iniciar")
                                        .font(.caption2.weight(.bold))
                                        .foregroundStyle(.black)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 6)
                                        .background(AppTheme.accentGreen)
                                        .clipShape(Capsule())
                                }
                                Button(role: .destructive) {
                                    store.deleteCardioRoutine(cardio.id)
                                } label: {
                                    Image(systemName: "trash")
                                        .font(.caption2)
                                        .foregroundStyle(AppTheme.inkSecondary)
                                }
                            }
                            .padding(11)
                            .background(AppTheme.bgChip)
                            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
                        }
                    }
                    .darkCard(radius: 25)

                    // Importar respaldo de la PWA web
                    VStack(alignment: .leading, spacing: 8) {
                        Text("¿Ya registraste sesiones en la web?")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)
                        Text("Exporta el respaldo JSON desde el ícono de descarga en la PWA web y súbelo aquí para importar tus entrenamientos sin perder progreso.")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)
                        Button {
                            showBackupImporter = true
                        } label: {
                            Label("Importar respaldo JSON (Web)", systemImage: "square.and.arrow.down")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(AppTheme.accentVioletLight)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 8)
                                .background(AppTheme.bgChip)
                                .clipShape(Capsule())
                                .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .darkCard(radius: 20)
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
            .sheet(isPresented: $showAddCardio) {
                AddCardioRoutineSheet(profileId: store.activeProfile.id) { created in
                    store.saveCardioRoutine(created)
                }
            }
            .sheet(item: $swapTarget) { target in
                ExerciseSwapSheet(
                    store: store,
                    routineId: target.routineId,
                    dayId: target.dayId,
                    routineExercise: target.routineExercise
                ) {}
            }
            .fileImporter(
                isPresented: $showBackupImporter,
                allowedContentTypes: [.json],
                allowsMultipleSelection: false
            ) { result in
                if case .success(let urls) = result, let url = urls.first {
                    store.importWebBackupJSON(from: url)
                }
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
