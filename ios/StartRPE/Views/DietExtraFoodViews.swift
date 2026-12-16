import SwiftUI

struct ExtraFoodRebalanceCard: View {
    @Bindable var store: AppStore
    let plan: DietPlan

    @State private var showAddSheet = false

    var body: some View {
        let report = DietRebalanceEngine.evaluate(
            plan: plan,
            entry: store.todayHealthRecord,
            latestInBody: store.latestInBodyScan
        )

        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Comida extra y Ajuste")
                        .font(.subheadline.weight(.bold))
                        .foregroundStyle(AppTheme.inkPrimary)
                    Text(report.extraFoods.isEmpty
                         ? "¿Comiste algo fuera del plan? Añádelo y calculamos cómo ajustar tus comidas."
                         : report.headline)
                        .font(.caption2)
                        .foregroundStyle(report.status == .overBudget ? AppTheme.accentAmber : AppTheme.inkSecondary)
                }
                Spacer(minLength: 6)
                Button {
                    showAddSheet = true
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "plus")
                        Text("Comida extra")
                    }
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.black)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 7)
                    .background(AppTheme.accentGreen)
                    .clipShape(Capsule())
                }
            }

            if !report.extraFoods.isEmpty {
                // 1. Lista de comidas extra registradas hoy
                VStack(spacing: 6) {
                    ForEach(report.extraFoods) { item in
                        HStack(spacing: 8) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.name)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(AppTheme.inkPrimary)
                                Text("\(item.calories) kcal · \(item.proteinGrams)g P · \(item.carbsGrams)g C · \(item.fatGrams)g G")
                                    .font(.caption2)
                                    .monospacedDigit()
                                    .foregroundStyle(AppTheme.inkSecondary)
                            }
                            Spacer()
                            Button(role: .destructive) {
                                store.deleteExtraFood(item.id)
                            } label: {
                                Image(systemName: "trash")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.accentRed.opacity(0.85))
                            }
                        }
                        .padding(10)
                        .background(AppTheme.bgChip)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }

                // 2. Balance diario en vivo (Meta vs Consumido + Restante)
                VStack(spacing: 8) {
                    HStack {
                        Text("RECUENTO HOY (PLAN MARCADO + EXTRA)")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(AppTheme.inkSecondary)
                        Spacer()
                        Text(report.remainingKcal >= 0
                             ? "Quedan \(report.remainingKcal) kcal"
                             : "Excedido +\(abs(report.remainingKcal)) kcal")
                            .font(.caption2.weight(.bold))
                            .monospacedDigit()
                            .foregroundStyle(report.remainingKcal >= 0 ? AppTheme.accentGreen : AppTheme.accentAmber)
                    }

                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        macroBalanceTile(
                            label: "CALORÍAS",
                            consumed: report.totalConsumedKcal,
                            target: report.targetKcal,
                            unit: "kcal",
                            accent: AppTheme.accentGreen
                        )
                        macroBalanceTile(
                            label: "PROTEÍNA",
                            consumed: report.totalConsumedProtein,
                            target: report.targetProtein,
                            unit: "g",
                            accent: AppTheme.accentVioletLight
                        )
                        macroBalanceTile(
                            label: "CARBOHIDRATOS",
                            consumed: report.totalConsumedCarbs,
                            target: report.targetCarbs,
                            unit: "g",
                            accent: AppTheme.inkPrimary
                        )
                        macroBalanceTile(
                            label: "GRASAS",
                            consumed: report.totalConsumedFat,
                            target: report.targetFat,
                            unit: "g",
                            accent: AppTheme.accentAmber
                        )
                    }
                }

                // 3. Plan de Ajuste Inteligente (Macros + Equivalentes SMAE)
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 6) {
                        Image(systemName: "slider.horizontal.3")
                            .foregroundStyle(report.status == .overBudget ? AppTheme.accentAmber : AppTheme.accentGreen)
                        Text("CÓMO AJUSTAR PARA MANTENERTE EN RANGO")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(report.status == .overBudget ? AppTheme.accentAmber : AppTheme.accentGreen)
                    }

                    // Chips rápidos de equivalentes SMAE
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            if report.fatEqToTrim > 0 {
                                eqChip("−\(report.fatEqToTrim) eq Grasas (~\(report.fatGramsToTrim)g)", color: AppTheme.accentAmber)
                            }
                            if report.carbEqToTrim > 0 {
                                eqChip("−\(report.carbEqToTrim) eq Cereales (~\(report.carbsGramsToTrim)g)", color: AppTheme.accentVioletLight)
                            }
                            if report.proteinEqCredit > 0 {
                                eqChip("−\(report.proteinEqCredit) eq Prot (ya cubiertos)", color: AppTheme.accentGreen)
                            } else {
                                eqChip("✓ Proteína intacta", color: AppTheme.accentGreen)
                            }
                        }
                    }

                    VStack(alignment: .leading, spacing: 5) {
                        guidanceRow(icon: "bolt.shield.fill", title: "Proteína:", text: report.proteinGuidance, color: AppTheme.accentGreen)
                        guidanceRow(icon: "drop.halffull", title: "Grasas:", text: report.fatGuidance, color: AppTheme.accentAmber)
                        guidanceRow(icon: "leaf.fill", title: "Carbs:", text: report.carbGuidance, color: AppTheme.accentVioletLight)
                    }

                    // Ajuste concreto comida por comida pendiente
                    if !report.mealAdjustments.isEmpty {
                        Divider().overlay(AppTheme.rule)
                        Text("AJUSTE EN TUS COMIDAS RESTANTES")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(AppTheme.inkSecondary)

                        ForEach(report.mealAdjustments) { adj in
                            VStack(alignment: .leading, spacing: 2) {
                                Text(adj.mealName)
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(AppTheme.inkPrimary)
                                Text(adj.detail)
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkRow)
                            }
                            .padding(8)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(AppTheme.bgSurface)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                        }
                    }

                    if let tip = report.softRecoveryTip {
                        HStack(alignment: .top, spacing: 8) {
                            Image(systemName: "figure.walk")
                                .foregroundStyle(AppTheme.accentAmber)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(tip)
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.inkRow)
                                if report.suggestedZone2Minutes != nil {
                                    Button("Abrir Cardio Zona 2 →") {
                                        store.trainMode = .cardio
                                        store.selectedTab = .train
                                    }
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(AppTheme.accentGreen)
                                }
                            }
                        }
                        .padding(9)
                        .background(AppTheme.accentAmber.opacity(0.10))
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
                .padding(12)
                .background(AppTheme.bgHist)
                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 16)
                        .stroke(report.status == .overBudget ? AppTheme.accentAmber.opacity(0.45) : AppTheme.bgForest, lineWidth: 1)
                )
            }
        }
        .darkCard(radius: 22)
        .sheet(isPresented: $showAddSheet) {
            AddExtraFoodSheet { entry in
                store.addExtraFood(entry)
            }
        }
    }

    private func macroBalanceTile(
        label: String,
        consumed: Int,
        target: Int,
        unit: String,
        accent: Color
    ) -> some View {
        let ratio = target > 0 ? min(1.0, Double(consumed) / Double(target)) : 0
        let over = consumed > target
        let rem = target - consumed

        return VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(label)
                    .font(.system(size: 8, weight: .bold))
                    .foregroundStyle(AppTheme.inkSecondary)
                Spacer()
                Text(rem >= 0 ? "−\(rem)\(unit == "kcal" ? "" : unit)" : "+\(abs(rem))\(unit == "kcal" ? "" : unit)")
                    .font(.system(size: 9, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(over ? AppTheme.accentRed : AppTheme.accentGreen)
            }
            Text("\(consumed) / \(target) \(unit)")
                .font(.caption.weight(.bold))
                .monospacedDigit()
                .foregroundStyle(AppTheme.inkPrimary)
            ProgressView(value: ratio)
                .tint(over ? AppTheme.accentRed : accent)
        }
        .padding(9)
        .background(AppTheme.bgChip)
        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func eqChip(_ text: String, color: Color) -> some View {
        Text(text)
            .font(.system(size: 10, weight: .bold))
            .foregroundStyle(color)
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(color.opacity(0.14))
            .clipShape(Capsule())
    }

    private func guidanceRow(icon: String, title: String, text: String, color: Color) -> some View {
        HStack(alignment: .top, spacing: 6) {
            Image(systemName: icon)
                .font(.caption2)
                .foregroundStyle(color)
                .frame(width: 14)
                .padding(.top, 2)
            Text("\(Text(title).bold()) \(text)")
                .font(.caption2)
                .foregroundStyle(AppTheme.inkRow)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

// MARK: - Sheet para añadir Comida Extra

struct AddExtraFoodSheet: View {
    @Environment(\.dismiss) private var dismiss
    let onAdd: (ExtraFoodEntry) -> Void

    @State private var name: String = ""
    @State private var caloriesText: String = ""
    @State private var proteinText: String = ""
    @State private var carbsText: String = ""
    @State private var fatText: String = ""
    @State private var multiplier: Double = 1.0
    @State private var selectedPreset: ExtraFoodPreset?

    private var computedKcal: Int {
        if let explicit = Int(caloriesText.trimmingCharacters(in: .whitespaces)), explicit > 0 {
            return explicit
        }
        let p = Int(proteinText.trimmingCharacters(in: .whitespaces)) ?? 0
        let c = Int(carbsText.trimmingCharacters(in: .whitespaces)) ?? 0
        let f = Int(fatText.trimmingCharacters(in: .whitespaces)) ?? 0
        return p * 4 + c * 4 + f * 9
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Presets rápidos (toca y ajusta porción)") {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(DietRebalanceEngine.quickPresets) { preset in
                                let isSel = selectedPreset?.id == preset.id
                                Button {
                                    selectedPreset = preset
                                    multiplier = 1.0
                                    applyPreset(preset, mult: 1.0)
                                } label: {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(preset.name)
                                            .font(.caption.weight(.bold))
                                            .foregroundStyle(isSel ? .black : AppTheme.inkPrimary)
                                        Text("\(preset.calories) kcal · \(preset.proteinGrams)P/\(preset.carbsGrams)C/\(preset.fatGrams)G")
                                            .font(.system(size: 10))
                                            .foregroundStyle(isSel ? .black.opacity(0.75) : AppTheme.inkSecondary)
                                    }
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 8)
                                    .background(isSel ? AppTheme.accentGreen : AppTheme.bgChip)
                                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.vertical, 4)
                    }

                    if let preset = selectedPreset {
                        Picker("Porción", selection: $multiplier) {
                            Text("×0.5").tag(0.5)
                            Text("×1").tag(1.0)
                            Text("×1.5").tag(1.5)
                            Text("×2").tag(2.0)
                        }
                        .pickerStyle(.segmented)
                        .onChange(of: multiplier) { _, newMult in
                            applyPreset(preset, mult: newMult)
                        }
                    }
                }

                Section("Detalle de la comida extra") {
                    TextField("¿Qué comiste? (ej. 2 tacos de asada)", text: $name)
                    numericRow("Proteína (g)", text: $proteinText)
                    numericRow("Carbohidratos (g)", text: $carbsText)
                    numericRow("Grasas (g)", text: $fatText)
                    numericRow("Calorías (kcal) — auto si lo dejas vacío", text: $caloriesText)
                }

                if computedKcal > 0 {
                    Section("Impacto estimado") {
                        let f = Int(fatText.trimmingCharacters(in: .whitespaces)) ?? 0
                        let c = Int(carbsText.trimmingCharacters(in: .whitespaces)) ?? 0
                        let eqG = max(0, Int((Double(f) / 5.0).rounded()))
                        let eqC = max(0, Int((Double(c) / 15.0).rounded()))
                        VStack(alignment: .leading, spacing: 4) {
                            Text("+\(computedKcal) kcal totales")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(AppTheme.accentGreen)
                            Text("Equivale aprox. a \(eqG) eq de Grasa y \(eqC) eq de Cereal en tu plan SMAE.")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
            .navigationTitle("Añadir comida extra")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Añadir") {
                        let p = Int(proteinText.trimmingCharacters(in: .whitespaces)) ?? 0
                        let c = Int(carbsText.trimmingCharacters(in: .whitespaces)) ?? 0
                        let f = Int(fatText.trimmingCharacters(in: .whitespaces)) ?? 0
                        let kcal = computedKcal
                        guard kcal > 0 || p > 0 || c > 0 || f > 0 else { return }
                        let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
                        let entry = ExtraFoodEntry(
                            id: "extra-\(UUID().uuidString.prefix(8))",
                            name: cleanName.isEmpty ? "Comida extra" : cleanName,
                            calories: kcal,
                            proteinGrams: p,
                            carbsGrams: c,
                            fatGrams: f,
                            loggedAt: Date()
                        )
                        onAdd(entry)
                        dismiss()
                    }
                    .fontWeight(.bold)
                    .disabled(computedKcal <= 0)
                }
            }
        }
    }

    private func numericRow(_ title: String, text: Binding<String>) -> some View {
        HStack {
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
            Spacer()
            TextField("0", text: text)
                .keyboardType(.numberPad)
                .multilineTextAlignment(.trailing)
                .frame(width: 80)
        }
    }

    private func applyPreset(_ preset: ExtraFoodPreset, mult: Double) {
        name = mult == 1.0 ? preset.name : "\(preset.name) (×\(String(format: "%g", mult)))"
        caloriesText = "\(Int((Double(preset.calories) * mult).rounded()))"
        proteinText = "\(Int((Double(preset.proteinGrams) * mult).rounded()))"
        carbsText = "\(Int((Double(preset.carbsGrams) * mult).rounded()))"
        fatText = "\(Int((Double(preset.fatGrams) * mult).rounded()))"
    }
}
