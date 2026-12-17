import PhotosUI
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

// MARK: - Sheet para añadir Comida Extra (México SMAE + Open Food Facts + Barras + OCR Etiqueta)

struct AddExtraFoodSheet: View {
    @Environment(\.dismiss) private var dismiss
    let onAdd: (ExtraFoodEntry) -> Void

    enum InputTab: String, CaseIterable, Identifiable {
        case mexico = "México (62)"
        case online = "Barras / MX"
        case manual = "Confirmar"

        var id: String { rawValue }
    }

    @State private var tab: InputTab = .mexico

    // Catálogo offline México
    @State private var localSearch: String = ""
    @State private var selectedCategory: ExtraFoodCategory?

    // Open Food Facts MX + Código de barras + OCR Etiqueta
    @State private var onlineQuery: String = ""
    @State private var onlineResults: [FoodSearchResult] = []
    @State private var isSearchingOnline = false
    @State private var onlineError: String?
    @State private var showBarcodeScanner = false
    @State private var labelPhotoItem: PhotosPickerItem?
    @State private var isScanningLabel = false

    // Base editable (Confirmar / Manual)
    @State private var baseName: String = ""
    @State private var baseKcal: Int = 0
    @State private var baseP: Int = 0
    @State private var baseC: Int = 0
    @State private var baseF: Int = 0
    @State private var sourceBadge: String?
    @State private var multiplier: Double = 1.0
    @State private var selectedOFF: FoodSearchResult?
    @State private var usePer100g = false

    @State private var name: String = ""
    @State private var caloriesText: String = ""
    @State private var proteinText: String = ""
    @State private var carbsText: String = ""
    @State private var fatText: String = ""

    private var filteredLocalPresets: [ExtraFoodPreset] {
        let q = localSearch.trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
        return DietRebalanceEngine.quickPresets.filter { p in
            if let cat = selectedCategory, p.category != cat { return false }
            if q.isEmpty { return true }
            let hay = "\(p.name) \(p.portionHint) \(p.category.rawValue)"
                .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
            return hay.contains(q)
        }
    }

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
            VStack(spacing: 10) {
                Picker("Origen", selection: $tab) {
                    ForEach(InputTab.allCases) { t in
                        Text(t.rawValue).tag(t)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, 16)
                .padding(.top, 8)

                switch tab {
                case .mexico:
                    mexicoCatalogTab
                case .online:
                    onlineAndBarcodeTab
                case .manual:
                    confirmManualTab
                }
            }
            .background(AppTheme.bgScreen)
            .navigationTitle("Añadir comida extra")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Añadir") {
                        saveAndDismiss()
                    }
                    .fontWeight(.bold)
                    .disabled(computedKcal <= 0)
                }
            }
            .sheet(isPresented: $showBarcodeScanner) {
                BarcodeScannerSheet { code in
                    Task { await lookupBarcode(code) }
                }
            }
            .onChange(of: labelPhotoItem) { _, newItem in
                guard let newItem else { return }
                Task { await handleLabelPhoto(newItem) }
            }
        }
    }

    // MARK: - Tab 1: Catálogo Mexicano Offline (62 platillos SMAE)

    private var mexicoCatalogTab: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(AppTheme.inkSecondary)
                TextField("Ej. tacos, chilaquiles, sushi, latte, cerveza...", text: $localSearch)
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.inkPrimary)
                if !localSearch.isEmpty {
                    Button { localSearch = "" } label: {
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
                    categoryChip(title: "Todos", cat: nil)
                    ForEach(ExtraFoodCategory.allCases) { cat in
                        categoryChip(title: cat.rawValue, cat: cat)
                    }
                }
                .padding(.horizontal, 16)
            }

            ScrollView {
                LazyVStack(spacing: 8) {
                    ForEach(filteredLocalPresets) { preset in
                        Button {
                            loadPreset(preset)
                        } label: {
                            HStack(spacing: 10) {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(preset.name)
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(AppTheme.inkPrimary)
                                        .multilineTextAlignment(.leading)
                                    Text("\(preset.portionHint) · \(preset.proteinGrams)P / \(preset.carbsGrams)C / \(preset.fatGrams)G")
                                        .font(.caption2)
                                        .monospacedDigit()
                                        .foregroundStyle(AppTheme.inkSecondary)
                                }
                                Spacer()
                                Text("\(preset.calories) kcal")
                                    .font(.caption.weight(.bold))
                                    .monospacedDigit()
                                    .foregroundStyle(AppTheme.accentGreen)
                                    .padding(.horizontal, 9)
                                    .padding(.vertical, 5)
                                    .background(AppTheme.bgHist)
                                    .clipShape(Capsule())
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
    }

    // MARK: - Tab 2: Open Food Facts México + Código de Barras + OCR Etiqueta

    private var onlineAndBarcodeTab: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                Button {
                    showBarcodeScanner = true
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "barcode.viewfinder")
                        Text("Código de barras")
                    }
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.black)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 11)
                    .background(AppTheme.accentGreen)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }

                PhotosPicker(selection: $labelPhotoItem, matching: .images) {
                    HStack(spacing: 5) {
                        Image(systemName: "doc.viewfinder")
                        Text(isScanningLabel ? "Leyendo..." : "Foto etiqueta")
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.inkPrimary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 11)
                    .background(AppTheme.bgCard)
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.rule, lineWidth: 1))
                }
                .disabled(isScanningLabel)
            }
            .padding(.horizontal, 16)

            // Buscador Open Food Facts México (gratis sin API key)
            HStack(spacing: 8) {
                Image(systemName: "globe")
                    .foregroundStyle(AppTheme.inkSecondary)
                TextField("Buscar en Open Food Facts MX (ej. Oikos, Bimbo)...", text: $onlineQuery)
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.inkPrimary)
                    .submitLabel(.search)
                    .onSubmit {
                        Task { await searchOnline() }
                    }
                Button {
                    Task { await searchOnline() }
                } label: {
                    if isSearchingOnline {
                        ProgressView()
                            .tint(AppTheme.accentGreen)
                    } else {
                        Text("Buscar")
                            .font(.caption.weight(.bold))
                            .foregroundStyle(AppTheme.accentGreen)
                    }
                }
                .disabled(isSearchingOnline || onlineQuery.trimmingCharacters(in: .whitespaces).count < 2)
            }
            .padding(10)
            .background(AppTheme.bgChip)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(AppTheme.rule, lineWidth: 1))
            .padding(.horizontal, 16)

            if let onlineError {
                Text(onlineError)
                    .font(.caption)
                    .foregroundStyle(AppTheme.accentAmber)
                    .padding(.horizontal, 16)
            }

            ScrollView {
                LazyVStack(spacing: 8) {
                    if onlineResults.isEmpty && !isSearchingOnline {
                        VStack(spacing: 8) {
                            Image(systemName: "barcode.viewfinder")
                                .font(.title)
                                .foregroundStyle(AppTheme.inkSecondary)
                            Text("Open Food Facts México (gratis)")
                                .font(.caption.weight(.bold))
                                .foregroundStyle(AppTheme.inkPrimary)
                            Text("Escanea el código de barras de cualquier producto del súper/OXXO, busca por marca o toma foto a la tabla nutrimental.")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.inkSecondary)
                                .multilineTextAlignment(.center)
                        }
                        .padding(24)
                        .frame(maxWidth: .infinity)
                        .background(AppTheme.bgCard)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    } else {
                        ForEach(onlineResults) { item in
                            Button {
                                loadOnlineResult(item)
                            } label: {
                                HStack(spacing: 10) {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(item.displayTitle)
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(AppTheme.inkPrimary)
                                            .multilineTextAlignment(.leading)
                                        Text("\(item.servingLabel) · \(item.proteinGrams)P / \(item.carbsGrams)C / \(item.fatGrams)G")
                                            .font(.caption2)
                                            .monospacedDigit()
                                            .foregroundStyle(AppTheme.inkSecondary)
                                    }
                                    Spacer()
                                    Text("\(item.calories) kcal")
                                        .font(.caption.weight(.bold))
                                        .monospacedDigit()
                                        .foregroundStyle(AppTheme.accentGreen)
                                        .padding(.horizontal, 9)
                                        .padding(.vertical, 5)
                                        .background(AppTheme.bgHist)
                                        .clipShape(Capsule())
                                }
                                .padding(12)
                                .background(AppTheme.bgCard)
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
                            }
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 20)
            }
        }
    }

    // MARK: - Tab 3: Confirmar / Manual

    private var confirmManualTab: some View {
        Form {
            if let sourceBadge {
                Section {
                    Label(sourceBadge, systemImage: "checkmark.seal.fill")
                        .font(.caption)
                        .foregroundStyle(AppTheme.accentGreen)

                    if let off = selectedOFF, off.caloriesPer100g != nil {
                        Picker("Base", selection: $usePer100g) {
                            Text(off.servingLabel).tag(false)
                            Text("Por 100 g/ml").tag(true)
                        }
                        .pickerStyle(.segmented)
                        .onChange(of: usePer100g) { _, per100 in
                            applyOFFBase(off, per100: per100)
                        }
                    }

                    if baseKcal > 0 {
                        Picker("Porción / Cantidad", selection: $multiplier) {
                            Text("×0.5").tag(0.5)
                            Text("×1").tag(1.0)
                            Text("×1.5").tag(1.5)
                            Text("×2").tag(2.0)
                            Text("×3").tag(3.0)
                        }
                        .pickerStyle(.segmented)
                        .onChange(of: multiplier) { _, mult in
                            applyMultiplier(mult)
                        }
                    }
                }
            }

            Section("Detalle de la comida extra") {
                TextField("¿Qué comiste? (ej. 2 tacos de asada)", text: $name)
                numericRow("Proteína (g)", text: $proteinText)
                numericRow("Carbohidratos (g)", text: $carbsText)
                numericRow("Grasas (g)", text: $fatText)
                numericRow("Calorías (kcal) — auto si vacío", text: $caloriesText)
            }

            if computedKcal > 0 {
                Section("Impacto estimado en tu plan SMAE") {
                    let f = Int(fatText.trimmingCharacters(in: .whitespaces)) ?? 0
                    let c = Int(carbsText.trimmingCharacters(in: .whitespaces)) ?? 0
                    let eqG = max(0, Int((Double(f) / 5.0).rounded()))
                    let eqC = max(0, Int((Double(c) / 15.0).rounded()))
                    VStack(alignment: .leading, spacing: 4) {
                        Text("+\(computedKcal) kcal totales")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(AppTheme.accentGreen)
                        Text("Equivale aprox. a \(eqG) eq de Grasa y \(eqC) eq de Cereal. Toca Añadir para ver el ajuste exacto comida por comida.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    // MARK: - Helpers & Async Calls

    private func categoryChip(title: String, cat: ExtraFoodCategory?) -> some View {
        let isSel = selectedCategory == cat
        return Button {
            selectedCategory = cat
        } label: {
            Text(title)
                .font(.caption2.weight(isSel ? .bold : .regular))
                .foregroundStyle(isSel ? .black : AppTheme.inkRow)
                .padding(.horizontal, 11)
                .padding(.vertical, 6)
                .background(isSel ? AppTheme.accentGreen : AppTheme.bgChip)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(isSel ? AppTheme.accentGreen : AppTheme.rule, lineWidth: 1))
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

    private func loadPreset(_ preset: ExtraFoodPreset) {
        selectedOFF = nil
        usePer100g = false
        baseName = preset.name
        baseKcal = preset.calories
        baseP = preset.proteinGrams
        baseC = preset.carbsGrams
        baseF = preset.fatGrams
        sourceBadge = "Catálogo México SMAE (\(preset.portionHint))"
        multiplier = 1.0
        applyMultiplier(1.0)
        tab = .manual
    }

    private func loadOnlineResult(_ item: FoodSearchResult) {
        selectedOFF = item
        usePer100g = false
        sourceBadge = item.barcode != nil
            ? "Open Food Facts MX · Código \(item.barcode!)"
            : "Open Food Facts MX · \(item.servingLabel)"
        applyOFFBase(item, per100: false)
        tab = .manual
    }

    private func applyOFFBase(_ item: FoodSearchResult, per100: Bool) {
        baseName = item.displayTitle
        if per100, let k100 = item.caloriesPer100g {
            baseKcal = k100
            baseP = item.proteinPer100g ?? item.proteinGrams
            baseC = item.carbsPer100g ?? item.carbsGrams
            baseF = item.fatPer100g ?? item.fatGrams
        } else {
            baseKcal = item.calories
            baseP = item.proteinGrams
            baseC = item.carbsGrams
            baseF = item.fatGrams
        }
        multiplier = 1.0
        applyMultiplier(1.0)
    }

    private func applyMultiplier(_ mult: Double) {
        name = mult == 1.0 ? baseName : "\(baseName) (×\(String(format: "%g", mult)))"
        caloriesText = "\(Int((Double(baseKcal) * mult).rounded()))"
        proteinText = "\(Int((Double(baseP) * mult).rounded()))"
        carbsText = "\(Int((Double(baseC) * mult).rounded()))"
        fatText = "\(Int((Double(baseF) * mult).rounded()))"
    }

    private func searchOnline() async {
        isSearchingOnline = true
        onlineError = nil
        defer { isSearchingOnline = false }
        do {
            let found = try await OpenFoodFactsService.search(query: onlineQuery)
            onlineResults = found
            if found.isEmpty {
                onlineError = "Sin resultados en Open Food Facts MX. Prueba con otro nombre, escanea el código de barras o usa Foto etiqueta."
            }
        } catch {
            onlineError = error.localizedDescription
        }
    }

    private func lookupBarcode(_ code: String) async {
        isSearchingOnline = true
        onlineError = nil
        defer { isSearchingOnline = false }
        do {
            let item = try await OpenFoodFactsService.lookupBarcode(code)
            loadOnlineResult(item)
        } catch {
            onlineError = error.localizedDescription
            tab = .online
        }
    }

    private func handleLabelPhoto(_ item: PhotosPickerItem) async {
        isScanningLabel = true
        onlineError = nil
        defer {
            isScanningLabel = false
            labelPhotoItem = nil
        }
        do {
            guard let data = try await item.loadTransferable(type: Data.self) else { return }
            #if canImport(UIKit)
            let parsed = try await OpenFoodFactsService.scanNutritionLabel(fromImageData: data)
            selectedOFF = nil
            usePer100g = false
            baseName = parsed.name
            baseKcal = parsed.calories
            baseP = parsed.proteinGrams
            baseC = parsed.carbsGrams
            baseF = parsed.fatGrams
            sourceBadge = "Apple Vision OCR (Etiqueta nutrimental)"
            multiplier = 1.0
            applyMultiplier(1.0)
            tab = .manual
            #endif
        } catch {
            onlineError = error.localizedDescription
        }
    }

    private func saveAndDismiss() {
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
}
