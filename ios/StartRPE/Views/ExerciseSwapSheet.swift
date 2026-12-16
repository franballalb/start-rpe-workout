import SwiftUI

struct ExerciseSwapSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: AppStore

    let routineId: String
    let dayId: String
    let routineExercise: RoutineExercise
    let onSwapped: () -> Void

    @State private var searchText: String = ""
    @State private var selectedMuscle: MuscleGroup?
    @State private var showCreateCustom = false
    @State private var customName: String = ""
    @State private var customMuscle: MuscleGroup = .chest
    @State private var customEquipment: Equipment = .machine

    private var currentExercise: Exercise? {
        store.exercise(byId: routineExercise.exerciseId)
    }

    private var filteredCatalog: [Exercise] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
        return store.db.exercises
            .filter { ex in
                if let m = selectedMuscle, ex.muscleGroup != m { return false }
                if q.isEmpty { return true }
                let hay = "\(ex.name) \(ex.muscleGroup.displayName) \(ex.equipment.displayName)"
                    .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
                return hay.contains(q)
            }
            .sorted { a, b in
                // Mostrar primero el ejercicio actual o los del mismo grupo muscular
                let sameA = a.muscleGroup == currentExercise?.muscleGroup
                let sameB = b.muscleGroup == currentExercise?.muscleGroup
                if sameA != sameB { return sameA }
                return a.name.localizedCaseInsensitiveCompare(b.name) == .orderedAscending
            }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 10) {
                // Ejercicio actual
                VStack(alignment: .leading, spacing: 4) {
                    Text("REEMPLAZANDO EN ESTA RUTINA")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(AppTheme.inkSecondary)
                    HStack {
                        Text(routineExercise.customLabel ?? currentExercise?.name ?? routineExercise.exerciseId)
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)
                        Spacer()
                        if let m = currentExercise?.muscleGroup {
                            Text(m.displayName)
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(AppTheme.accentGreen)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(AppTheme.bgHist)
                                .clipShape(Capsule())
                        }
                    }
                }
                .padding(12)
                .background(AppTheme.bgCard)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
                .padding(.horizontal, 16)

                // Buscador
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .foregroundStyle(AppTheme.inkSecondary)
                    TextField("Buscar en el catálogo (\(store.db.exercises.count) ejercicios)...", text: $searchText)
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.inkPrimary)
                    if !searchText.isEmpty {
                        Button {
                            searchText = ""
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundStyle(AppTheme.inkSecondary)
                        }
                    }
                }
                .padding(10)
                .background(AppTheme.bgChip)
                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.rule, lineWidth: 1))
                .padding(.horizontal, 16)

                // Filtro de grupo muscular
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        muscleFilterChip(title: "Todos", group: nil)
                        if let cur = currentExercise?.muscleGroup {
                            muscleFilterChip(title: "★ \(cur.displayName)", group: cur)
                        }
                        ForEach(MuscleGroup.allCases) { group in
                            if group != currentExercise?.muscleGroup {
                                muscleFilterChip(title: group.displayName, group: group)
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                }

                // Crear ejercicio personalizado rápido
                if showCreateCustom {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Nuevo ejercicio personalizado")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.accentGreen)
                        TextField("Nombre (ej. Prensa Pendular Unilateral)", text: $customName)
                            .font(.subheadline)
                            .padding(9)
                            .background(AppTheme.bgRow)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                        HStack {
                            Picker("Músculo", selection: $customMuscle) {
                                ForEach(MuscleGroup.allCases) { m in
                                    Text(m.displayName).tag(m)
                                }
                            }
                            .pickerStyle(.menu)
                            Spacer()
                            Picker("Equipo", selection: $customEquipment) {
                                ForEach(Equipment.allCases) { eq in
                                    Text(eq.displayName).tag(eq)
                                }
                            }
                            .pickerStyle(.menu)
                        }
                        HStack {
                            Button("Cancelar") { showCreateCustom = false }
                                .font(.caption)
                                .foregroundStyle(AppTheme.inkSecondary)
                            Spacer()
                            Button("Crear y usar") {
                                let trimmed = customName.trimmingCharacters(in: .whitespacesAndNewlines)
                                guard !trimmed.isEmpty else { return }
                                let created = store.addCustomExercise(
                                    name: trimmed,
                                    muscleGroup: customMuscle,
                                    equipment: customEquipment
                                )
                                selectExercise(created)
                            }
                            .font(.caption.weight(.bold))
                            .foregroundStyle(.black)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 7)
                            .background(AppTheme.accentGreen)
                            .clipShape(Capsule())
                        }
                    }
                    .padding(12)
                    .background(AppTheme.bgCard)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.accentGreen.opacity(0.45), lineWidth: 1))
                    .padding(.horizontal, 16)
                }

                // Lista de ejercicios del catálogo
                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(filteredCatalog) { ex in
                            let isCurrent = ex.id == routineExercise.exerciseId
                            Button {
                                selectExercise(ex)
                            } label: {
                                HStack(spacing: 10) {
                                    VStack(alignment: .leading, spacing: 3) {
                                        HStack(spacing: 6) {
                                            Text(ex.name)
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(AppTheme.inkPrimary)
                                                .multilineTextAlignment(.leading)
                                            if isCurrent {
                                                Text("ACTUAL")
                                                    .font(.system(size: 8, weight: .bold))
                                                    .foregroundStyle(.black)
                                                    .padding(.horizontal, 6)
                                                    .padding(.vertical, 2)
                                                    .background(AppTheme.accentGreen)
                                                    .clipShape(Capsule())
                                            }
                                        }
                                        HStack(spacing: 6) {
                                            Text(ex.muscleGroup.displayName)
                                                .foregroundStyle(AppTheme.accentGreen)
                                            Text("·")
                                                .foregroundStyle(AppTheme.inkSecondary)
                                            Text(ex.equipment.displayName)
                                                .foregroundStyle(AppTheme.inkSecondary)
                                            if ex.isWeightedCalisthenics {
                                                Text("· Lastrado")
                                                    .foregroundStyle(AppTheme.accentVioletLight)
                                            }
                                        }
                                        .font(.caption2)
                                    }
                                    Spacer()
                                    Image(systemName: isCurrent ? "checkmark.circle.fill" : "arrow.left.arrow.right.circle")
                                        .foregroundStyle(isCurrent ? AppTheme.accentGreen : AppTheme.inkSecondary)
                                }
                                .padding(12)
                                .background(isCurrent ? AppTheme.bgHist : AppTheme.bgCard)
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 16)
                                        .stroke(isCurrent ? AppTheme.accentGreen : AppTheme.rule, lineWidth: 1)
                                )
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 20)
                }
            }
            .padding(.top, 10)
            .background(AppTheme.bgScreen)
            .navigationTitle("Cambiar ejercicio")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        customMuscle = currentExercise?.muscleGroup ?? .chest
                        showCreateCustom.toggle()
                    } label: {
                        Label("Nuevo", systemImage: "plus")
                            .font(.caption.weight(.semibold))
                    }
                }
            }
            .onAppear {
                selectedMuscle = currentExercise?.muscleGroup
            }
        }
    }

    private func muscleFilterChip(title: String, group: MuscleGroup?) -> some View {
        let isSelected = selectedMuscle == group
        return Button {
            selectedMuscle = group
        } label: {
            Text(title)
                .font(.caption2.weight(isSelected ? .bold : .regular))
                .foregroundStyle(isSelected ? .black : AppTheme.inkRow)
                .padding(.horizontal, 11)
                .padding(.vertical, 6)
                .background(isSelected ? AppTheme.accentGreen : AppTheme.bgChip)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(isSelected ? AppTheme.accentGreen : AppTheme.rule, lineWidth: 1))
        }
    }

    private func selectExercise(_ ex: Exercise) {
        store.swapRoutineExercise(
            routineId: routineId,
            dayId: dayId,
            routineExerciseId: routineExercise.id,
            newExercise: ex
        )
        onSwapped()
        dismiss()
    }
}
