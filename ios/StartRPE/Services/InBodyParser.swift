import Foundation
import PDFKit
import Vision
#if canImport(UIKit)
import UIKit
#endif

enum InBodyParserError: LocalizedError {
    case invalidImage
    case unreadablePDF
    case emptyText

    var errorDescription: String? {
        switch self {
        case .invalidImage:
            return "No se pudo leer la imagen seleccionada. Intenta con una foto más nítida o un PDF."
        case .unreadablePDF:
            return "No se pudo abrir el PDF de InBody."
        case .emptyText:
            return "No se detectó texto legible en la hoja de InBody."
        }
    }
}

enum InBodyParser {

    // MARK: - Vision OCR (Imagen / Foto / Captura)

    #if canImport(UIKit)
    static func extractText(fromImageData data: Data) async throws -> String {
        guard let image = UIImage(data: data), let cgImage = image.cgImage else {
            throw InBodyParserError.invalidImage
        }
        return try await extractText(from: cgImage)
    }

    static func extractText(from cgImage: CGImage) async throws -> String {
        try await Task.detached(priority: .userInitiated) {
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages = ["es-MX", "es-ES", "en-US"]
            request.usesLanguageCorrection = true

            let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
            try handler.perform([request])

            let observations = request.results ?? []
            guard !observations.isEmpty else {
                throw InBodyParserError.emptyText
            }

            // Reconstruir filas espacialmente (top-to-bottom, agrupando por banda vertical Y)
            // para conservar pares "Etiqueta -> Valor" en la misma línea de la hoja LookinBody 120.
            let items: [(text: String, minX: CGFloat, midY: CGFloat)] = observations.compactMap { obs in
                guard let text = obs.topCandidates(1).first?.string.trimmingCharacters(in: .whitespacesAndNewlines),
                      !text.isEmpty else { return nil }
                return (text, obs.boundingBox.minX, obs.boundingBox.midY)
            }

            let sortedByY = items.sorted { $0.midY > $1.midY }
            var rows: [[(text: String, minX: CGFloat, midY: CGFloat)]] = []
            let rowTolerance: CGFloat = 0.014

            for item in sortedByY {
                if let lastIdx = rows.indices.last,
                   let refY = rows[lastIdx].first?.midY,
                   abs(refY - item.midY) <= rowTolerance {
                    rows[lastIdx].append(item)
                } else {
                    rows.append([item])
                }
            }

            let lines = rows.map { row in
                row.sorted { $0.minX < $1.minX }
                    .map(\.text)
                    .joined(separator: "  ")
            }

            let full = lines.joined(separator: "\n")
            guard !full.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw InBodyParserError.emptyText
            }
            return full
        }.value
    }
    #endif

    // MARK: - PDFKit Extraction

    static func extractText(fromPDF url: URL) throws -> String {
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }

        guard let doc = PDFDocument(url: url) else {
            throw InBodyParserError.unreadablePDF
        }
        var pages: [String] = []
        for idx in 0..<doc.pageCount {
            if let pageText = doc.page(at: idx)?.string, !pageText.isEmpty {
                pages.append(pageText)
            }
        }
        let combined = pages.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !combined.isEmpty else {
            throw InBodyParserError.emptyText
        }
        return combined
    }

    // MARK: - LookinBody 120 / InBody Spanish & English Parser

    static func parse(
        text: String,
        profileId: String,
        sourceName: String = "Escáner InBody",
        fallbackDate: Date = Date()
    ) -> InBodyScan {
        let normalized = text
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        let lines = normalized
            .components(separatedBy: "\n")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }

        let measuredAt = extractMeasuredDate(from: normalized) ?? fallbackDate
        let dateKey = DateKeyFormatter.localDateKey(from: measuredAt)

        // Puntuación InBody (ej. "80 /100 puntos" o "78/100")
        let score = firstInt(
            in: normalized,
            patterns: [
                #"Puntuaci[oó]n\s+InBody[^\d]{0,25}(\d{2,3})\s*/\s*100"#,
                #"InBody\s+Score[^\d]{0,25}(\d{2,3})\s*/\s*100"#,
                #"(\d{2,3})\s*/\s*100\s*puntos"#,
            ],
            validRange: 30...110
        )

        // Composición Corporal & Músculo-Grasa
        let waterL = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["agua corporal total", "total body water", "tbw"],
            validRange: 18...75
        )
        let proteinKg = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["proteinas", "proteínas", "protein"],
            validRange: 4...25
        )
        let mineralsKg = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["minerales", "minerals"],
            validRange: 1.2...8.0
        )

        let weightKg = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["peso (kg)", "peso", "weight (kg)", "weight"],
            excludeKeywords: ["ideal", "control", "objetivo", "target"],
            validRange: 35...180
        ) ?? 0

        let smmKg = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["masa de musculo esqueletico", "masa de músculo esquelético", "mme", "skeletal muscle mass", "smm"],
            excludeKeywords: ["control"],
            validRange: 12...70
        ) ?? 0

        let bfmKg = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["masa grasa corporal", "body fat mass", "masa grasa"],
            excludeKeywords: ["porcentaje", "control", "segmental"],
            validRange: 2...90
        )

        let pbfPct = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["porcentaje de grasa corporal", "pgc", "percent body fat", "pbf"],
            validRange: 3...60
        )

        let bmi = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["imc", "bmi"],
            validRange: 13...50
        )

        let bmrKcal = firstInt(
            in: normalized,
            patterns: [
                #"Tasa\s+Metab[oó]lica\s+Basal[^\d]{0,20}(\d{3,4})\s*kcal"#,
                #"Basal\s+Metabolic\s+Rate[^\d]{0,20}(\d{3,4})\s*kcal"#,
                #"BMR[^\d]{0,12}(\d{3,4})"#,
                #"(\d{4})\s*kcal\s*\(\s*\d{3,4}"#,
            ],
            validRange: 900...3500
        )

        let whr = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["relacion cintura-cadera", "relación cintura-cadera", "waist-hip ratio", "whr"],
            validRange: 0.55...1.35
        )

        let visceral = firstInt(
            in: normalized,
            patterns: [
                #"Nivel\s+de\s+Grasa\s+Visceral[^\d]{0,18}(\d{1,2})"#,
                #"Grasa\s+Visceral[^\d]{0,18}(\d{1,2})"#,
                #"Visceral\s+Fat\s+Level[^\d]{0,18}(\d{1,2})"#,
            ],
            validRange: 1...30
        )

        let obesityPct = firstInt(
            in: normalized,
            patterns: [
                #"Grado\s+de\s+Obesidad[^\d]{0,18}(\d{2,3})\s*%"#,
                #"Obesity\s+Degree[^\d]{0,18}(\d{2,3})\s*%"#,
            ],
            validRange: 60...220
        )

        let idealWeight = extractMetricValue(
            lines: lines,
            fullText: normalized,
            keywords: ["peso ideal", "target weight"],
            validRange: 35...150
        )
        let weightControl = extractSignedMetricValue(lines: lines, keywords: ["control de peso", "weight control"], validRange: -60...60)
        let fatControl = extractSignedMetricValue(lines: lines, keywords: ["control de grasa", "fat control"], validRange: -60...60)
        let muscleControl = extractSignedMetricValue(lines: lines, keywords: ["control de musculo", "control de músculo", "muscle control"], validRange: -20...40)

        // Derivación inteligente si el OCR omitió alguno entre BFM y PGC
        let resolvedBfm: Double
        let resolvedPbf: Double
        if let f = bfmKg, let p = pbfPct {
            resolvedBfm = f
            resolvedPbf = p
        } else if let f = bfmKg, weightKg > 0 {
            resolvedBfm = f
            resolvedPbf = ((f / weightKg) * 1000).rounded() / 10
        } else if let p = pbfPct, weightKg > 0 {
            resolvedPbf = p
            resolvedBfm = ((weightKg * p / 100.0) * 10).rounded() / 10
        } else {
            resolvedBfm = bfmKg ?? 0
            resolvedPbf = pbfPct ?? 0
        }

        return InBodyScan(
            id: "inbody-\(dateKey)-\(UUID().uuidString.prefix(6))",
            profileId: profileId,
            measuredAt: measuredAt,
            dateKey: dateKey,
            inBodyScore: score,
            weightKg: round1(weightKg),
            skeletalMuscleMassKg: round1(smmKg),
            bodyFatMassKg: round1(resolvedBfm),
            bodyFatPercent: round1(resolvedPbf),
            bmi: bmi.map(round1),
            bmrKcal: bmrKcal,
            visceralFatLevel: visceral,
            waistHipRatio: whr.map { ($0 * 100).rounded() / 100 },
            obesityDegreePct: obesityPct,
            totalBodyWaterL: waterL.map(round1),
            proteinKg: proteinKg.map(round1),
            mineralsKg: mineralsKg.map { ($0 * 100).rounded() / 100 },
            idealWeightKg: idealWeight.map(round1),
            weightControlKg: weightControl.map(round1),
            fatControlKg: fatControl.map(round1),
            muscleControlKg: muscleControl.map(round1),
            segmentalLean: nil,
            segmentalFat: nil,
            sourceName: sourceName,
            notes: nil
        )
    }

    // MARK: - Regex & Line Matching Helpers

    private static func extractMeasuredDate(from text: String) -> Date? {
        // 1. Formato LookinBody 120: 2026.11.04. 12:47 o 2026.10.07 13:01
        if let m = firstGroups(in: text, pattern: #"(\d{4})[./-](\d{2})[./-](\d{2})\.?\s*(\d{2}):(\d{2})"#),
           m.count >= 5,
           let y = Int(m[0]), let mo = Int(m[1]), let d = Int(m[2]),
           let h = Int(m[3]), let mi = Int(m[4]),
           (2018...2035).contains(y), (1...12).contains(mo), (1...31).contains(d) {
            var comps = DateComponents()
            comps.year = y
            comps.month = mo
            comps.day = d
            comps.hour = h
            comps.minute = mi
            if let date = Calendar.current.date(from: comps) {
                return date
            }
        }

        // 2. Formato solo fecha YYYY.MM.DD o YYYY-MM-DD
        if let m = firstGroups(in: text, pattern: #"(\d{4})[./-](\d{2})[./-](\d{2})"#),
           m.count >= 3,
           let y = Int(m[0]), let mo = Int(m[1]), let d = Int(m[2]),
           (2018...2035).contains(y), (1...12).contains(mo), (1...31).contains(d) {
            var comps = DateComponents()
            comps.year = y
            comps.month = mo
            comps.day = d
            comps.hour = 12
            if let date = Calendar.current.date(from: comps) {
                return date
            }
        }

        // 3. Formato DD/MM/YYYY
        if let m = firstGroups(in: text, pattern: #"(\d{2})[/-](\d{2})[/-](\d{4})"#),
           m.count >= 3,
           let d = Int(m[0]), let mo = Int(m[1]), let y = Int(m[2]),
           (2018...2035).contains(y), (1...12).contains(mo), (1...31).contains(d) {
            var comps = DateComponents()
            comps.year = y
            comps.month = mo
            comps.day = d
            comps.hour = 12
            if let date = Calendar.current.date(from: comps) {
                return date
            }
        }
        return nil
    }

    private static func extractMetricValue(
        lines: [String],
        fullText: String,
        keywords: [String],
        excludeKeywords: [String] = [],
        validRange: ClosedRange<Double>
    ) -> Double? {
        for (idx, line) in lines.enumerated() {
            let fold = foldKey(line)
            guard keywords.contains(where: { fold.contains(foldKey($0)) }) else { continue }
            if excludeKeywords.contains(where: { fold.contains(foldKey($0)) }) { continue }

            // Quitar rangos entre paréntesis como "(58.6~79.3)" antes de buscar el valor real
            let cleaned = stripParenthesizedRanges(line)
            if let val = firstDecimal(in: cleaned, validRange: validRange) {
                return val
            }
            // Si el valor vino en la siguiente línea OCR
            if idx + 1 < lines.count {
                let nextCleaned = stripParenthesizedRanges(lines[idx + 1])
                if let val = firstDecimal(in: nextCleaned, validRange: validRange) {
                    return val
                }
            }
        }
        return nil
    }

    private static func extractSignedMetricValue(
        lines: [String],
        keywords: [String],
        validRange: ClosedRange<Double>
    ) -> Double? {
        for line in lines {
            let fold = foldKey(line)
            guard keywords.contains(where: { fold.contains(foldKey($0)) }) else { continue }
            if let match = firstGroups(in: line, pattern: #"([+\-−]?\d+(?:[.,]\d+)?)\s*kg"#), let raw = match.first {
                let norm = raw.replacingOccurrences(of: "−", with: "-").replacingOccurrences(of: ",", with: ".")
                if let val = Double(norm), validRange.contains(val) {
                    return val
                }
            }
        }
        return nil
    }

    private static func stripParenthesizedRanges(_ line: String) -> String {
        guard let regex = try? NSRegularExpression(pattern: #"\([^)]*[~–\-][^)]*\)"#) else { return line }
        let range = NSRange(line.startIndex..., in: line)
        return regex.stringByReplacingMatches(in: line, range: range, withTemplate: " ")
    }

    private static func firstDecimal(in text: String, validRange: ClosedRange<Double>) -> Double? {
        guard let regex = try? NSRegularExpression(pattern: #"(?<![\d.])(\d{1,3}(?:[.,]\d{1,2})?)(?![\d.])"#) else { return nil }
        let range = NSRange(text.startIndex..., in: text)
        for match in regex.matches(in: text, range: range) {
            guard match.numberOfRanges > 1, let r = Range(match.range(at: 1), in: text) else { continue }
            let raw = String(text[r]).replacingOccurrences(of: ",", with: ".")
            if let v = Double(raw), validRange.contains(v) {
                return v
            }
        }
        return nil
    }

    private static func firstInt(in text: String, patterns: [String], validRange: ClosedRange<Int>) -> Int? {
        for pattern in patterns {
            if let groups = firstGroups(in: text, pattern: pattern),
               let first = groups.first,
               let val = Int(first),
               validRange.contains(val) {
                return val
            }
        }
        return nil
    }

    private static func firstGroups(in text: String, pattern: String) -> [String]? {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else { return nil }
        let range = NSRange(text.startIndex..., in: text)
        guard let match = regex.firstMatch(in: text, range: range) else { return nil }
        var out: [String] = []
        for idx in 1..<match.numberOfRanges {
            if let r = Range(match.range(at: idx), in: text) {
                out.append(String(text[r]))
            }
        }
        return out
    }

    private static func foldKey(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
    }

    private static func round1(_ v: Double) -> Double {
        (v * 10).rounded() / 10
    }
}
