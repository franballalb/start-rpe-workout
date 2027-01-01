import Foundation
import PDFKit

enum DietPDFParser {
    static func extractText(from url: URL) throws -> String {
        let accessed = url.startAccessingSecurityScopedResource()
        defer {
            if accessed { url.stopAccessingSecurityScopedResource() }
        }
        guard let doc = PDFDocument(url: url) else {
            throw NSError(
                domain: "StartRPE.DietPDF",
                code: 1,
                userInfo: [NSLocalizedDescriptionKey: "No se pudo abrir el archivo PDF seleccionado."]
            )
        }
        var pages: [String] = []
        for idx in 0..<doc.pageCount {
            if let page = doc.page(at: idx), let text = page.string {
                pages.append(text)
            }
        }
        return pages.joined(separator: "\n\n")
    }

    static func parse(text: String, profileId: String, fileName: String? = nil) -> DietPlan {
        let normalized = text.replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let lines = normalized
            .components(separatedBy: "\n")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }

        let goal = parseGoal(normalized)
        let calories = parseCalories(normalized)
        let explicitMacros = parseExplicitMacros(normalized)
        let water = parseWaterTarget(normalized) ?? 2.5
        let nutritionist = firstMatch(
            pattern: #"((?:Ln\.?|Lic\.?|Nut\.?|Dra?\.?)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){1,3})"#,
            in: normalized
        )
        let planDate = firstMatch(
            pattern: #"(\d{1,2}\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+\d{2,4}|\d{4}-\d{2}-\d{2})"#,
            in: normalized,
            caseInsensitive: true
        )
        let durationWeeks = firstMatch(pattern: #"duraci[oó]n\s*:\s*(\d+)\s*semanas?"#, in: normalized, caseInsensitive: true).flatMap(Int.init)

        let turnoRows = parseTurnoTable(lines)
        var meals: [DietMeal] = []
        var supplements: [String] = []
        var freeFoods: [String] = []
        var guidelines: [String] = []
        var labStudies: String?
        var hasNightCasein = false

        var currentMealIndex: Int?
        var colacionCount = 0
        var section: String = "none"
        let headerLine = lines.first ?? ""

        for line in lines {
            if !headerLine.isEmpty && line == headerLine && !meals.isEmpty { continue }

            let lower = line.folding(options: .diacriticInsensitive, locale: .current).lowercased()
            if lower.hasPrefix("estudios:") {
                currentMealIndex = nil
                section = "none"
                labStudies = line.replacingOccurrences(of: #"(?i)^estudios\s*:\s*"#, with: "", options: .regularExpression)
                continue
            }
            if lower.hasPrefix("suplementos:") {
                currentMealIndex = nil
                section = "supplements"
                let rest = line.replacingOccurrences(of: #"(?i)^suplementos\s*:\s*"#, with: "", options: .regularExpression)
                if !rest.isEmpty { supplements.append(rest) }
                continue
            }
            if lower.hasPrefix("indicaciones:") {
                currentMealIndex = nil
                section = "guidelines"
                continue
            }
            if lower.hasPrefix("antropometria") {
                currentMealIndex = nil
                section = "none"
                continue
            }
            if lower.hasPrefix("snacks libres:") || lower.hasPrefix("libres:") {
                let rest = line.replacingOccurrences(of: #"(?i)^(snacks libres|libres)\s*:\s*"#, with: "", options: .regularExpression)
                if !rest.isEmpty { freeFoods.append(rest) }
                continue
            }
            if lower.contains("caseina antes de dormir") {
                hasNightCasein = true
                if let idx = currentMealIndex {
                    meals[idx].items.append(cleanBullet(line))
                }
                continue
            }

            if let mealHeading = matchMealHeading(line, colacionCount: &colacionCount) {
                section = "none"
                let order = meals.count + 1
                let turno = order <= turnoRows.count ? turnoRows[order - 1] : nil
                let initialItems = mealHeading.rest.isEmpty ? [] : [cleanBullet(mealHeading.rest)]
                meals.append(
                    DietMeal(
                        id: "meal-\(order)",
                        order: order,
                        name: mealHeading.title,
                        timeWindow: turno?.timeWindow,
                        equivalents: turno?.equivalents,
                        items: initialItems
                    )
                )
                currentMealIndex = meals.count - 1
                continue
            }

            let cleaned = cleanBullet(line)
            guard !cleaned.isEmpty else { continue }

            if section == "supplements" {
                supplements.append(cleaned)
            } else if section == "guidelines" {
                if !cleaned.lowercased().hasPrefix("http") {
                    guidelines.append(cleaned)
                }
            } else if let idx = currentMealIndex {
                meals[idx].items.append(cleaned)
            }
        }

        let estimated = explicitMacros.protein == nil ? estimateMacros(from: turnoRows, hasNightCasein: hasNightCasein) : nil
        let baseName = fileName?
            .replacingOccurrences(of: #"(?i)\.pdf$"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: "_", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        let now = Date()
        return DietPlan(
            id: "diet-\(UUID().uuidString.prefix(8))",
            profileId: profileId,
            name: (baseName?.isEmpty == false ? baseName! : "Plan de Alimentación"),
            fileName: fileName,
            nutritionist: nutritionist,
            planDate: planDate,
            durationWeeks: durationWeeks,
            goalType: goal.type,
            goalLabel: goal.label,
            targetCalories: calories,
            proteinGrams: explicitMacros.protein ?? estimated?.protein,
            carbsGrams: explicitMacros.carbs ?? estimated?.carbs,
            fatGrams: explicitMacros.fat ?? estimated?.fat,
            macrosEstimatedFromEquivalents: explicitMacros.protein == nil && estimated != nil,
            waterTargetLiters: water,
            meals: meals,
            supplements: supplements,
            freeFoods: freeFoods,
            guidelines: guidelines,
            labStudiesNote: labStudies,
            anthropometry: parseAnthropometry(lines, planDate: planDate),
            active: true,
            createdAt: now,
            updatedAt: now
        )
    }

    /// Vitamina D se toma 1 vez por semana (solo los domingos).
    static func isSundayOnlySupplement(_ name: String) -> Bool {
        let norm = name
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
            .lowercased()
        return norm.contains("vitamina d") || norm.contains("vitamin d")
    }

    static func isSunday(_ date: Date = Date()) -> Bool {
        Calendar.current.component(.weekday, from: date) == 1
    }

    static func dueSupplements(for plan: DietPlan, on date: Date = Date()) -> [String] {
        let sunday = isSunday(date)
        return plan.supplements.filter { supp in
            !isSundayOnlySupplement(supp) || sunday
        }
    }

    static func sundayOnlySupplements(for plan: DietPlan) -> [String] {
        plan.supplements.filter { isSundayOnlySupplement($0) }
    }

    static func computeAdherence(plan: DietPlan?, entry: DailyHealthRecord?, on date: Date = Date()) -> (mealsDone: Int, mealsTotal: Int, suppsDone: Int, suppsTotal: Int, waterLiters: Double, waterTarget: Double, isFreeDay: Bool, pct: Int) {
        let waterTarget = plan?.waterTargetLiters ?? 2.5
        let water = entry?.waterLiters ?? 0
        let isFree = entry?.isFreeDay ?? false
        guard let plan else {
            return (0, 0, 0, 0, water, waterTarget, isFree, 0)
        }
        let validMealIds = Set(plan.meals.map(\.id))
        let mealsDone = (entry?.completedMealIds ?? []).filter { validMealIds.contains($0) }.count
        let dueSupps = dueSupplements(for: plan, on: date)
        let validSupps = Set(dueSupps)
        let suppsDone = (entry?.completedSupplements ?? []).filter { validSupps.contains($0) }.count

        if isFree {
            return (mealsDone, plan.meals.count, suppsDone, dueSupps.count, water, waterTarget, true, 100)
        }

        var earned = 0.0
        var totalW = 0.0
        if !plan.meals.isEmpty {
            earned += (Double(mealsDone) / Double(plan.meals.count)) * 65.0
            totalW += 65.0
        }
        if !dueSupps.isEmpty {
            earned += (Double(suppsDone) / Double(dueSupps.count)) * 20.0
            totalW += 20.0
        }
        if waterTarget > 0 {
            earned += min(1.0, water / waterTarget) * 15.0
            totalW += 15.0
        }
        let pct = totalW > 0 ? Int(((earned / totalW) * 100.0).rounded()) : 0
        return (mealsDone, plan.meals.count, suppsDone, dueSupps.count, water, waterTarget, false, pct)
    }

    // MARK: - Helpers

    private struct TurnoRow {
        let equivalents: DietEquivalents
        let timeWindow: String
    }

    private static func cleanBullet(_ raw: String) -> String {
        raw.replacingOccurrences(of: #"^[\s•·o○▪▸\-–—]+"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func firstMatch(pattern: String, in text: String, caseInsensitive: Bool = false) -> String? {
        let opts: NSRegularExpression.Options = caseInsensitive ? [.caseInsensitive] : []
        guard let regex = try? NSRegularExpression(pattern: pattern, options: opts),
              let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              match.numberOfRanges > 1,
              let range = Range(match.range(at: 1), in: text) else {
            return nil
        }
        return String(text[range]).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func parseGoal(_ text: String) -> (type: DietGoalType, label: String) {
        let rawGoal = firstMatch(pattern: #"objetivo\s*:\s*([^\n|]+)"#, in: text, caseInsensitive: true) ?? ""
        let probe = (rawGoal.isEmpty ? String(text.prefix(600)) : rawGoal)
            .folding(options: .diacriticInsensitive, locale: .current)
            .lowercased()

        let cleanedLabel = rawGoal
            .replacingOccurrences(of: #"(?i)\b\d[\d.,]*\s*k?cal\b"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)

        if probe.contains("control de grasa") || probe.contains("perdida de grasa") || probe.contains("deficit") || probe.contains("definicion") {
            return (.fatLoss, cleanedLabel.isEmpty ? DietGoalType.fatLoss.displayName : cleanedLabel)
        }
        if probe.contains("volumen") || probe.contains("superavit") || probe.contains("masa muscular") || probe.contains("hipertrofia") {
            return (.muscleGain, cleanedLabel.isEmpty ? DietGoalType.muscleGain.displayName : cleanedLabel)
        }
        if probe.contains("recomposicion") || probe.contains("recomp") {
            return (.recomp, cleanedLabel.isEmpty ? DietGoalType.recomp.displayName : cleanedLabel)
        }
        return (.maintenance, cleanedLabel.isEmpty ? DietGoalType.maintenance.displayName : cleanedLabel)
    }

    private static func parseCalories(_ text: String) -> Int? {
        guard let raw = firstMatch(pattern: #"\b(\d{1,2}[,.]\d{3}|\d{3,4})\s*(?:k?cal|calor[ií]as)\b"#, in: text, caseInsensitive: true) else {
            return nil
        }
        let cleaned = raw.replacingOccurrences(of: ",", with: "").replacingOccurrences(of: ".", with: "")
        guard let val = Int(cleaned), val >= 800, val <= 6500 else { return nil }
        return val
    }

    private static func parseExplicitMacros(_ text: String) -> (protein: Int?, carbs: Int?, fat: Int?) {
        let filtered = text.components(separatedBy: "\n").filter { line in
            let l = line.lowercased()
            return !l.contains("opciones de prote") && !l.contains("peso crudo") && !l.contains("peso cocido") && !l.contains("pollo") && !l.contains("pescado")
        }.joined(separator: "\n")

        let p = firstMatch(pattern: #"prote[ií]nas?\s*[:\-]?\s*(\d{2,3})\s*g\b"#, in: filtered, caseInsensitive: true).flatMap(Int.init)
        let c = firstMatch(pattern: #"carbo(?:hidrato)?s?\s*[:\-]?\s*(\d{2,3})\s*g\b"#, in: filtered, caseInsensitive: true).flatMap(Int.init)
        let f = firstMatch(pattern: #"(?:grasas?|l[ií]pidos?|fats?)\s*[:\-]?\s*(\d{2,3})\s*g\b"#, in: filtered, caseInsensitive: true).flatMap(Int.init)
        return (p, c, f)
    }

    private static func parseWaterTarget(_ text: String) -> Double? {
        if let regex = try? NSRegularExpression(pattern: #"agua\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:a|[-–])\s*(\d+(?:\.\d+)?)\s*l"#, options: .caseInsensitive),
           let m = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
           let r1 = Range(m.range(at: 1), in: text),
           let r2 = Range(m.range(at: 2), in: text),
           let low = Double(text[r1]), let high = Double(text[r2]) {
            return (((low + high) / 2.0) * 10).rounded() / 10
        }
        if let single = firstMatch(pattern: #"agua\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*l(?:itros?)?"#, in: text, caseInsensitive: true),
           let v = Double(single), v > 0, v <= 10 {
            return v
        }
        return nil
    }

    private static func parseTurnoTable(_ lines: [String]) -> [TurnoRow] {
        guard let headerIdx = lines.firstIndex(where: { $0.lowercased().contains("turno") && $0.contains("C") && $0.contains("P") }) else {
            return []
        }
        var rows: [TurnoRow] = []
        let regex = try? NSRegularExpression(
            pattern: #"^(\d)\s+([\d\s]+?)\s+((?:m[aá]x\.?\s*)?\d{1,2}:\d{2}(?:\s*[–\-]\s*\d{1,2}:\d{2})?(?:\s*[ap]m)?)$"#,
            options: .caseInsensitive
        )
        let upper = min(lines.count, headerIdx + 14)
        for i in (headerIdx + 1)..<upper {
            let line = lines[i]
            if line.lowercased().hasPrefix("desayuno") { break }
            guard let regex,
                  let m = regex.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
                  let rTurno = Range(m.range(at: 1), in: line),
                  let rNums = Range(m.range(at: 2), in: line),
                  let rTime = Range(m.range(at: 3), in: line) else { continue }
            let turno = Int(line[rTurno]) ?? 0
            let nums = line[rNums].split(whereSeparator: \.isWhitespace).compactMap { Int($0) }
            let timeWindow = String(line[rTime])
            var eq = DietEquivalents()
            if nums.count == 5 {
                eq = DietEquivalents(vegetables: nums[0], fruits: nums[1], cereals: nums[2], protein: nums[3], fats: nums[4])
            } else if nums.count == 4 {
                if turno == 2 || turno == 3 || turno == 5 {
                    eq = DietEquivalents(vegetables: nums[0], cereals: nums[1], protein: nums[2], fats: nums[3])
                } else {
                    eq = DietEquivalents(fruits: nums[0], cereals: nums[1], protein: nums[2], fats: nums[3])
                }
            } else if nums.count == 3 {
                eq = DietEquivalents(fruits: nums[0], protein: nums[1], fats: nums[2])
            }
            rows.append(TurnoRow(equivalents: eq, timeWindow: timeWindow))
        }
        return rows
    }

    private static func estimateMacros(from rows: [TurnoRow], hasNightCasein: Bool) -> (protein: Int, carbs: Int, fat: Int)? {
        guard !rows.isEmpty else { return nil }
        var v = 0, f = 0, c = 0, p = 0, g = 0
        for row in rows {
            v += row.equivalents.vegetables ?? 0
            f += row.equivalents.fruits ?? 0
            c += row.equivalents.cereals ?? 0
            p += row.equivalents.protein ?? 0
            g += row.equivalents.fats ?? 0
        }
        guard v + f + c + p + g > 0 else { return nil }
        let protein = p * 7 + c * 2 + v * 2 + (hasNightCasein ? 24 : 0)
        let carbs = c * 15 + f * 15 + v * 4
        let fat = Int((Double(g) * 5.0 + Double(p) * 1.5).rounded())
        return (protein, carbs, fat)
    }

    private static func matchMealHeading(_ line: String, colacionCount: inout Int) -> (title: String, rest: String)? {
        guard line.count <= 48 else { return nil }
        let pattern = #"^(pre[- ]?entreno|desayuno|colaci[oó]n(?:\s*\d+)?|snack(?:\s*\d+)?|almuerzo|comida|merienda|post[- ]?entreno|cena)\s*:?\s*(.*)$"#
        guard let regex = try? NSRegularExpression(pattern: pattern, options: .caseInsensitive),
              let m = regex.firstMatch(in: line, range: NSRange(line.startIndex..., in: line)),
              let rTitle = Range(m.range(at: 1), in: line),
              let rRest = Range(m.range(at: 2), in: line) else {
            return nil
        }
        let rawTitle = String(line[rTitle]).folding(options: .diacriticInsensitive, locale: .current).lowercased()
        let title: String
        if rawTitle.hasPrefix("desayuno") { title = "Desayuno" }
        else if rawTitle.hasPrefix("colacion") || rawTitle.hasPrefix("snack") {
            colacionCount += 1
            title = "Colación \(colacionCount)"
        }
        else if rawTitle.hasPrefix("comida") || rawTitle.hasPrefix("almuerzo") { title = "Comida" }
        else if rawTitle.hasPrefix("cena") { title = "Cena" }
        else if rawTitle.hasPrefix("pre") { title = "Pre-entreno" }
        else if rawTitle.hasPrefix("post") { title = "Post-entreno" }
        else { title = String(line[rTitle]).capitalized }

        return (title, String(line[rRest]).trimmingCharacters(in: .whitespacesAndNewlines))
    }

    private static func parseAnthropometry(_ lines: [String], planDate: String?) -> AnthropometrySnapshot? {
        guard let startIdx = lines.firstIndex(where: { $0.folding(options: .diacriticInsensitive, locale: .current).lowercased().contains("antropometria") }) else {
            return nil
        }
        var snap = AnthropometrySnapshot(date: planDate)
        var skinfolds: [String: Double] = [:]
        let foldNames = ["Escapular", "Tricipital", "Bicipital", "Cresta iliaca", "Supraespinal", "Abdominal"]
        let upper = min(lines.count, startIdx + 20)
        for i in (startIdx + 1)..<upper {
            let line = lines[i]
            let lower = line.folding(options: .diacriticInsensitive, locale: .current).lowercased()
            if lower.hasPrefix("indicaciones") { break }
            guard let numStr = firstMatch(pattern: #"(\d+(?:[.,]\d+)?)\s*$"#, in: line),
                  let val = Double(numStr.replacingOccurrences(of: ",", with: ".")) else { continue }

            if let fold = foldNames.first(where: { lower.contains($0.lowercased()) }) {
                skinfolds[fold] = val
            } else if lower.contains("cintura") {
                snap.waistCm = val
            } else if lower.contains("cuad") {
                snap.quadCm = val
            } else if lower.contains("cadera") {
                snap.hipCm = val
            }
        }
        if !skinfolds.isEmpty { snap.skinfoldsMm = skinfolds }
        let hasAny = snap.waistCm != nil || snap.quadCm != nil || snap.hipCm != nil || snap.skinfoldsMm != nil
        return hasAny ? snap : nil
    }
}
