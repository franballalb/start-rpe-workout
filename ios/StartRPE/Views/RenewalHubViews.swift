import SwiftUI
import UIKit

// MARK: - Weekly Muscle Volume & Next-Week Priority Card

struct WeeklyVolumeCard: View {
    @Bindable var store: AppStore
    @State private var showAllMuscles = false

    var body: some View {
        let report = store.weeklyVolumeReport
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Balance Muscular Semanal")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)
                    Text("Últimos 7 días · \(report.sessionCount) ses. · \(report.totalWorkingSets) series efectivas\(report.totalWarmupSets > 0 ? " (+ \(report.totalWarmupSets) aprox.)" : "")")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.inkSecondary)
                }
                Spacer()
                Text("ACSM 2026")
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(AppTheme.accentGreen)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(AppTheme.bgHist)
                    .clipShape(Capsule())
            }

            // Next-week priority callout
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Image(systemName: report.nextWeekPriorities.isEmpty ? "checkmark.seal.fill" : "flame.fill")
                        .font(.caption)
                        .foregroundStyle(report.nextWeekPriorities.isEmpty ? AppTheme.accentGreen : AppTheme.accentAmber)
                    Text(report.nextWeekPriorities.isEmpty ? "Volumen semanal en objetivo" : "Prioridad próxima semana")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)
                }

                Text(report.summaryNote)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.inkRow)
                    .fixedSize(horizontal: false, vertical: true)

                if !report.nextWeekPriorities.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(report.nextWeekPriorities) { item in
                                Text("\(item.muscleGroup.displayName): \(item.workingSets)/\(item.minTarget) s")
                                    .font(.system(size: 10, weight: .bold))
                                    .foregroundStyle(AppTheme.accentAmber)
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 4)
                                    .background(AppTheme.accentAmber.opacity(0.14))
                                    .clipShape(Capsule())
                            }
                        }
                    }
                }
            }
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(AppTheme.bgChip)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.rule, lineWidth: 1))

            // Muscle breakdown bars
            let displayed = showAllMuscles
                ? report.muscleStats
                : Array(report.muscleStats.filter { $0.workingSets > 0 || $0.isCoreGroup }.prefix(6))

            VStack(spacing: 8) {
                ForEach(displayed) { stat in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(stat.muscleGroup.displayName)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Spacer()
                            Text("\(stat.workingSets) / \(stat.minTarget)–\(stat.maxTarget) series")
                                .font(.caption2.weight(.semibold))
                                .monospacedDigit()
                                .foregroundStyle(colorFor(stat.status))
                        }
                        GeometryReader { geo in
                            ZStack(alignment: .leading) {
                                Capsule()
                                    .fill(AppTheme.bgSurface)
                                    .frame(height: 6)
                                Capsule()
                                    .fill(colorFor(stat.status))
                                    .frame(width: max(stat.workingSets > 0 ? 8 : 0, geo.size.width * stat.progressRatio), height: 6)
                            }
                        }
                        .frame(height: 6)
                    }
                }
            }

            if report.muscleStats.count > 6 {
                Button {
                    showAllMuscles.toggle()
                } label: {
                    Text(showAllMuscles ? "Ver menos grupos" : "Ver todos los músculos (\(report.muscleStats.count))")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(AppTheme.accentGreen)
                }
            }
        }
        .darkCard(radius: 25)
    }

    private func colorFor(_ status: MuscleVolumeStat.Status) -> Color {
        switch status {
        case .optimal: return AppTheme.accentGreen
        case .low: return AppTheme.accentAmber
        case .high: return AppTheme.accentVioletLight
        }
    }
}

// MARK: - Suggestions / Bugs Box Sheet

struct SuggestionsBoxSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: AppStore
    var contextLabel: String? = nil

    @State private var category: SuggestionCategory = .bug
    @State private var draftText: String = ""

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Anota bugs o ideas al momento")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)
                        Text("Todo queda guardado aquí para revisarlo el jueves en la renovación semanal.")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.inkSecondary)

                        Picker("Categoría", selection: $category) {
                            ForEach(SuggestionCategory.allCases) { cat in
                                Text(cat.rawValue).tag(cat)
                            }
                        }
                        .pickerStyle(.segmented)

                        TextField("Ej. Al cambiar prensa por sentadilla quiero conservar el descanso...", text: $draftText, axis: .vertical)
                            .lineLimit(3...6)
                            .font(.subheadline)
                            .foregroundStyle(AppTheme.inkPrimary)
                            .padding(10)
                            .background(AppTheme.bgChip)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.rule, lineWidth: 1))

                        Button {
                            store.addSuggestion(category: category, text: draftText, contextLabel: contextLabel)
                            draftText = ""
                        } label: {
                            HStack(spacing: 6) {
                                Image(systemName: "plus.circle.fill")
                                Text("Guardar en caja")
                            }
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.inkOnAccent)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(AppTheme.accentGreen)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                        .disabled(draftText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                    .darkCard(radius: 22)

                    if !store.profileSuggestions.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text("Notas guardadas (\(store.pendingSuggestionsCount) pendientes)")
                                    .font(.subheadline.weight(.bold))
                                    .foregroundStyle(AppTheme.inkPrimary)
                                Spacer()
                                Button {
                                    UIPasteboard.general.string = store.formattedSuggestionsForRenewal()
                                    store.notify("Lista copiada para pegar en la renovación.")
                                } label: {
                                    HStack(spacing: 4) {
                                        Image(systemName: "doc.on.doc")
                                        Text("Copiar")
                                    }
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(AppTheme.accentGreen)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 5)
                                    .background(AppTheme.bgHist)
                                    .clipShape(Capsule())
                                }
                            }

                            ForEach(store.profileSuggestions) { item in
                                HStack(alignment: .top, spacing: 10) {
                                    Button {
                                        store.toggleSuggestionResolved(item.id)
                                    } label: {
                                        Image(systemName: item.resolved ? "checkmark.circle.fill" : "circle")
                                            .foregroundStyle(item.resolved ? AppTheme.accentGreen : AppTheme.inkSecondary)
                                    }

                                    VStack(alignment: .leading, spacing: 4) {
                                        HStack(spacing: 6) {
                                            Text(item.category.rawValue.uppercased())
                                                .font(.system(size: 9, weight: .bold))
                                                .foregroundStyle(item.category == .bug ? AppTheme.accentRed : AppTheme.accentGreen)
                                                .padding(.horizontal, 6)
                                                .padding(.vertical, 2)
                                                .background((item.category == .bug ? AppTheme.accentRed : AppTheme.accentGreen).opacity(0.14))
                                                .clipShape(Capsule())
                                            if let ctx = item.contextLabel {
                                                Text(ctx)
                                                    .font(.system(size: 10))
                                                    .foregroundStyle(AppTheme.inkSecondary)
                                            }
                                            Spacer()
                                            Text(DateKeyFormatter.shortDate(item.createdAt))
                                                .font(.system(size: 10))
                                                .foregroundStyle(AppTheme.inkSecondary)
                                        }
                                        Text(item.text)
                                            .font(.caption)
                                            .strikethrough(item.resolved)
                                            .foregroundStyle(item.resolved ? AppTheme.inkSecondary : AppTheme.inkPrimary)
                                    }

                                    Button(role: .destructive) {
                                        store.deleteSuggestion(item.id)
                                    } label: {
                                        Image(systemName: "trash")
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.inkSecondary)
                                    }
                                }
                                .padding(10)
                                .background(AppTheme.bgChip)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.rule, lineWidth: 1))
                            }
                        }
                        .darkCard(radius: 22)
                    }
                }
                .padding(16)
            }
            .background(AppTheme.bgScreen)
            .navigationTitle("Caja de Sugerencias")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                }
            }
        }
    }
}

// MARK: - Easy UI Personalization Sheet (Dark/Light + Accent Color)

struct ThemeSettingsSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var theme = ThemeManager.shared

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Modo de pantalla")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)

                        Picker("Apariencia", selection: $theme.appearanceMode) {
                            ForEach(AppAppearanceMode.allCases) { mode in
                                Text(mode.rawValue).tag(mode)
                            }
                        }
                        .pickerStyle(.segmented)
                    }
                    .darkCard(radius: 22)

                    VStack(alignment: .leading, spacing: 12) {
                        Text("Color principal")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.inkPrimary)

                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 92), spacing: 10)], spacing: 10) {
                            ForEach(AppAccentPreset.allCases) { preset in
                                let selected = theme.accentPreset == preset
                                Button {
                                    theme.accentPreset = preset
                                } label: {
                                    HStack(spacing: 8) {
                                        Circle()
                                            .fill(preset.color)
                                            .frame(width: 18, height: 18)
                                        Text(preset.rawValue)
                                            .font(.caption.weight(selected ? .bold : .medium))
                                            .foregroundStyle(AppTheme.inkPrimary)
                                    }
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 10)
                                    .padding(.horizontal, 8)
                                    .background(selected ? preset.color.opacity(0.18) : AppTheme.bgChip)
                                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 14)
                                            .stroke(selected ? preset.color : AppTheme.rule, lineWidth: selected ? 1.5 : 1)
                                    )
                                }
                            }
                        }
                    }
                    .darkCard(radius: 22)

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Vista previa")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.inkSecondary)
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Full ROM DB Press")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(AppTheme.inkPrimary)
                                Text("3×6–10 · RPE 8.5 · ACSM 2026")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkSecondary)
                            }
                            Spacer()
                            Text("Listo ✓")
                                .font(.caption2.weight(.bold))
                                .foregroundStyle(AppTheme.inkOnAccent)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 6)
                                .background(AppTheme.accentGreen)
                                .clipShape(Capsule())
                        }
                    }
                    .darkCard(radius: 22)
                }
                .padding(16)
            }
            .background(AppTheme.bgScreen)
            .navigationTitle("Personalizar Interfaz")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Listo") { dismiss() }
                }
            }
        }
    }
}

// MARK: - Add Exercise to Active Day Sheet

struct AddExerciseToDaySheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: AppStore

    let routineId: String
    let dayId: String
    let onAdded: (RoutineExercise) -> Void

    @State private var searchText: String = ""
    @State private var selectedMuscle: MuscleGroup?
    @State private var showCreateCustom = false
    @State private var customName: String = ""
    @State private var customMuscle: MuscleGroup = .chest
    @State private var customEquipment: Equipment = .machine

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
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 10) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .foregroundStyle(AppTheme.inkSecondary)
                    TextField("Buscar ejercicio para añadir...", text: $searchText)
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.inkPrimary)
                    if !searchText.isEmpty {
                        Button { searchText = "" } label: {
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

                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        muscleChip(title: "Todos", group: nil)
                        ForEach(MuscleGroup.allCases) { group in
                            muscleChip(title: group.displayName, group: group)
                        }
                    }
                    .padding(.horizontal, 16)
                }

                if showCreateCustom {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Crear ejercicio nuevo")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.accentGreen)
                        TextField("Nombre del ejercicio", text: $customName)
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
                            Button("Crear y añadir") {
                                let trimmed = customName.trimmingCharacters(in: .whitespacesAndNewlines)
                                guard !trimmed.isEmpty else { return }
                                let created = store.addCustomExercise(
                                    name: trimmed,
                                    muscleGroup: customMuscle,
                                    equipment: customEquipment
                                )
                                addExercise(created)
                            }
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.inkOnAccent)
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

                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(filteredCatalog) { ex in
                            Button {
                                addExercise(ex)
                            } label: {
                                HStack(spacing: 10) {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(ex.name)
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(AppTheme.inkPrimary)
                                            .multilineTextAlignment(.leading)
                                        HStack(spacing: 6) {
                                            Text(ex.muscleGroup.displayName)
                                                .foregroundStyle(AppTheme.accentGreen)
                                            Text("·")
                                                .foregroundStyle(AppTheme.inkSecondary)
                                            Text(ex.equipment.displayName)
                                                .foregroundStyle(AppTheme.inkSecondary)
                                        }
                                        .font(.caption2)
                                    }
                                    Spacer()
                                    Image(systemName: "plus.circle.fill")
                                        .foregroundStyle(AppTheme.accentGreen)
                                }
                                .padding(12)
                                .background(AppTheme.bgCard)
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 20)
                }
            }
            .padding(.top, 10)
            .background(AppTheme.bgScreen)
            .navigationTitle("Añadir ejercicio")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cerrar") { dismiss() }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showCreateCustom.toggle()
                    } label: {
                        Label("Nuevo", systemImage: "plus")
                            .font(.caption.weight(.semibold))
                    }
                }
            }
        }
    }

    private func muscleChip(title: String, group: MuscleGroup?) -> some View {
        let isSelected = selectedMuscle == group
        return Button {
            selectedMuscle = group
        } label: {
            Text(title)
                .font(.caption2.weight(isSelected ? .bold : .regular))
                .foregroundStyle(isSelected ? AppTheme.inkOnAccent : AppTheme.inkRow)
                .padding(.horizontal, 11)
                .padding(.vertical, 6)
                .background(isSelected ? AppTheme.accentGreen : AppTheme.bgChip)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(isSelected ? AppTheme.accentGreen : AppTheme.rule, lineWidth: 1))
        }
    }

    private func addExercise(_ ex: Exercise) {
        if let added = store.addExerciseToRoutineDay(routineId: routineId, dayId: dayId, exercise: ex) {
            onAdded(added)
        }
        dismiss()
    }
}
