import Foundation
import ImageIO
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

    // MARK: - Vision OCR (Imagen / Foto / Captura con orientación EXIF + separación 2 columnas)

    #if canImport(UIKit)
    static func extractText(fromImageData data: Data) async throws -> String {
        guard let image = UIImage(data: data), let cgImage = image.cgImage else {
            throw InBodyParserError.invalidImage
        }
        let orientation = cgImageOrientation(from: image.imageOrientation)
        return try await extractText(from: cgImage, orientation: orientation)
    }

    static func extractText(
        from cgImage: CGImage,
        orientation: CGImagePropertyOrientation = .up
    ) async throws -> String {
        try await Task.detached(priority: .userInitiated) {
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages = ["es-MX", "es-ES", "en-US"]
            request.usesLanguageCorrection = false // Evita que autocorrija decimales o abreviaturas MME/PGC/IMC

            let handler = VNImageRequestHandler(cgImage: cgImage, orientation: orientation, options: [:])
            try handler.perform([request])

            let observations = request.results ?? []
            guard !observations.isEmpty else {
                throw InBodyParserError.emptyText
            }

            struct OCRBox {
                let text: String
                let minX: CGFloat
                let midX: CGFloat
                let midY: CGFloat
            }

            let boxes: [OCRBox] = observations.compactMap { obs in
                guard let text = obs.topCandidates(1).first?.string
                    .trimmingCharacters(in: .whitespacesAndNewlines),
                      !text.isEmpty else { return nil }
                let bb = obs.boundingBox
                return OCRBox(text: text, minX: bb.minX, midX: bb.midX, midY: bb.midY)
            }

            func groupIntoLines(_ subset: [OCRBox], rowTolerance: CGFloat = 0.011) -> [String] {
                let sortedByY = subset.sorted { $0.midY > $1.midY }
                var rows: [[OCRBox]] = []
                for item in sortedByY {
                    if let lastIdx = rows.indices.last,
                       let refY = rows[lastIdx].first?.midY,
                       abs(refY - item.midY) <= rowTolerance {
                        rows[lastIdx].append(item)
                    } else {
                        rows.append([item])
                    }
                }
                return rows.map { row in
                    row.sorted { $0.minX < $1.minX }
                        .map(\.text)
                        .joined(separator: "  ")
                }
            }

            // LookinBody 120 usa diseño de 2 columnas claras:
            // - Encabezado superior (midY > 0.88): ID, Altura, Edad, Sexo, Fecha/hora del test
            // - Columna izquierda (midX < 0.635): Composición Corporal, Músculo-Grasa, Obesidad, Segmental, Historial
            // - Columna derecha (midX >= 0.635): Puntuación InBody, Control de Peso, Parámetros de Investigación (MME, BMR, WHR, Visceral, Obesidad)
            let headerBoxes = boxes.filter { $0.midY > 0.88 }
            let leftBoxes = boxes.filter { $0.midY <= 0.88 && $0.midX < 0.635 }
            let rightBoxes = boxes.filter { $0.midY <= 0.88 && $0.midX >= 0.635 }

            var sections: [String] = []
            if !headerBoxes.isEmpty {
                sections.append(contentsOf: groupIntoLines(headerBoxes, rowTolerance: 0.016))
            }
            if !rightBoxes.isEmpty {
                sections.append("[COL_DERECHA]")
                sections.append(contentsOf: groupIntoLines(rightBoxes, rowTolerance: 0.011))
            }
            if !leftBoxes.isEmpty {
                sections.append("[COL_IZQUIERDA]")
                sections.append(contentsOf: groupIntoLines(leftBoxes, rowTolerance: 0.011))
            }

            let full = sections.joined(separator: "\n")
            guard !full.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw InBodyParserError.emptyText
            }
            return full
        }.value
    }

    private static func cgImageOrientation(from ui: UIImage.Orientation) -> CGImagePropertyOrientation {
        switch ui {
        case .up: return .up
        case .down: return .down
        case .left: return .left
        case .right: return .right
        case .upMirrored: return .upMirrored
        case .downMirrored: return .downMirrored
        case .leftMirrored: return .leftMirrored
        case .rightMirrored: return .rightMirrored
        @unknown default: return .up
        }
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

        // Altura (cm) opcional del encabezado para validar IMC = peso / (altura_m^2)
        let heightCm = extractHeightCm(from: normalized)

        // Puntuación InBody (ej. "78/100 Puntos", "80 /100 puntos", o línea siguiente a "Puntuación InBody")
        let score = firstInt(
            in: normalized,
            patterns: [
                #"Puntuaci[oó]n\s+InBody[\s\S]{0,40}?(\d{2,3})\s*/\s*100"#,
                #"InBody\s+Score[\s\S]{0,40}?(\d{2,3})\s*/\s*100"#,
                #"(\d{2,3})\s*/\s*100\s*Puntos"#,
                #"(\d{2,3})\s*/\s*100"#,
            ],
            validRange: 30...110
        )

        // Composición Corporal (tabla superior limpia — nunca incluye escalas de barras)
        let waterL = extractMetricValue(
            lines: lines,
            keywords: ["agua corporal total", "total body water", "tbw"],
            validRange: 18...75
        )
        let proteinKg = extractMetricValue(
            lines: lines,
            keywords: ["proteinas", "proteínas", "protein"],
            excludeKeywords: ["analisis", "análisis", "cuerpo"],
            validRange: 4...25
        )
        let mineralsKg = extractMetricValue(
            lines: lines,
            keywords: ["minerales", "minerals"],
            excludeKeywords: ["analisis", "análisis", "cuerpo"],
            validRange: 1.2...8.0
        )

        // Peso: priorizar fila "La suma de lo anterior Peso (kg) 73.5 (58.6~79.3)" y evitar escalas de barras / Control de Peso / Peso Ideal
        let weightKg = extractMetricValue(
            lines: lines,
            keywords: ["la suma de lo anterior", "peso (kg)", "peso", "weight (kg)", "weight"],
            excludeKeywords: ["ideal", "control", "objetivo", "target", "analisis", "análisis", "corporal es la suma", "utilizando"],
            validRange: 35...180
        ) ?? extractHistoryLatest(lines: lines, labelKeywords: ["peso"], validRange: 35...180) ?? 0

        // Masa Grasa Corporal: priorizar tabla superior "Para almacenar el exceso de energía Masa Grasa Corporal (kg) 13.6"
        let bfmKg = extractMetricValue(
            lines: lines,
            keywords: ["para almacenar el exceso", "masa grasa corporal", "body fat mass"],
            excludeKeywords: ["porcentaje", "control", "segmental", "cuanto", "analisis", "análisis", "corporal es la suma"],
            validRange: 2...90
        )

        // MME (Masa de Músculo Esquelético):
        // En LookinBody 120 aparece LIMPIO en Parámetros de Investigación ("Masa de Músculo Esquelético 34.1 kg (29.5~36.1)")
        // y en las barras tiene la escala "70 80 90 100..." que filtramos estrictamente.
        let smmFromResearch = extractMetricValue(
            lines: lines,
            keywords: ["masa de musculo esqueletico", "masa de músculo esquelético", "skeletal muscle mass"],
            excludeKeywords: ["control", "compara", "cuanto", "larga"],
            validRange: 12...65
        )
        let smmKg = smmFromResearch
            ?? extractMetricValue(
                lines: lines,
                keywords: ["mme", "smm"],
                excludeKeywords: ["control", "compara"],
                validRange: 12...65
            )
            ?? extractHistoryLatest(lines: lines, labelKeywords: ["mme", "musculo esqueletico"], validRange: 12...65)
            ?? 0

        // PGC (% Grasa Corporal):
        // Validación física: si tenemos Peso y Masa Grasa Corporal de la tabla superior,
        // sabemos que PGC_esperado = (BFM / Peso) * 100 (ej. 13.6 / 73.5 * 100 = 18.5%).
        let expectedPbf: Double? = {
            guard let f = bfmKg, weightKg > 0 else { return nil }
            let calc = (f / weightKg) * 100.0
            return (3.0...60.0).contains(calc) ? round1(calc) : nil
        }()

        let rawPbf = extractBarChartMetric(
            lines: lines,
            keywords: ["porcentaje de grasa corporal", "pgc", "percent body fat", "pbf"],
            excludeKeywords: ["comparado", "analisis", "análisis"],
            validRange: 3...60,
            expectedValue: expectedPbf,
            tolerance: 2.5
        ) ?? extractHistoryLatest(lines: lines, labelKeywords: ["pgc"], validRange: 3...60)

        let resolvedBfm: Double
        let resolvedPbf: Double
        if let f = bfmKg, let p = rawPbf {
            // Si el valor OCR de PGC se desvía demasiado de la física (ej. tomó un tick de eje), usar el cálculo físico exacto
            if let exp = expectedPbf, abs(p - exp) > 2.0 {
                resolvedBfm = f
                resolvedPbf = exp
            } else {
                resolvedBfm = f
                resolvedPbf = p
            }
        } else if let f = bfmKg, let exp = expectedPbf {
            resolvedBfm = f
            resolvedPbf = exp
        } else if let p = rawPbf, weightKg > 0 {
            resolvedPbf = p
            resolvedBfm = round1(weightKg * p / 100.0)
        } else {
            resolvedBfm = bfmKg ?? 0
            resolvedPbf = rawPbf ?? 0
        }

        // IMC (kg/m²): validar contra peso / (altura_m^2) si detectamos altura en el encabezado
        let expectedBmi: Double? = {
            guard let h = heightCm, h >= 120, h <= 230, weightKg > 0 else { return nil }
            let hm = h / 100.0
            return round1(weightKg / (hm * hm))
        }()

        let rawBmi = extractBarChartMetric(
            lines: lines,
            keywords: ["imc", "indice de masa corporal", "índice de masa corporal", "bmi"],
            excludeKeywords: ["determinar", "utilizando", "analisis", "análisis"],
            validRange: 13...50,
            expectedValue: expectedBmi,
            tolerance: 1.5
        )
        let bmi: Double? = {
            if let b = rawBmi {
                if let exp = expectedBmi, abs(b - exp) > 1.5 { return exp }
                return b
            }
            return expectedBmi
        }()

        // Parámetros de Investigación (columna derecha — formato súper limpio)
        let bmrKcal = firstInt(
            in: normalized,
            patterns: [
                #"Tasa\s+Metab[oó]lica\s+B[aá]sal[^\d]{0,25}(\d{3,4})\s*kcal"#,
                #"Tasa\s+Metab[oó]lica\s+B[aá]sal[^\d]{0,25}(\d{3,4})"#,
                #"Basal\s+Metabolic\s+Rate[^\d]{0,25}(\d{3,4})"#,
                #"BMR[^\d]{0,15}(\d{3,4})"#,
                #"(\d{4})\s*kcal"#,
            ],
            validRange: 900...3500
        )

        let whr = extractMetricValue(
            lines: lines,
            keywords: ["relacion cintura-cadera", "relación cintura-cadera", "cintura-cadera", "waist-hip ratio", "whr"],
            validRange: 0.55...1.35
        )

        let visceral = firstInt(
            in: normalized,
            patterns: [
                #"Nivel\s+de\s+Grasa\s+Visceral[^\d]{0,25}(\d{1,2})"#,
                #"Grasa\s+Visceral[^\d]{0,25}(\d{1,2})"#,
                #"Visceral\s+Fat\s+Level[^\d]{0,25}(\d{1,2})"#,
            ],
            validRange: 1...30
        )

        let obesityPct = firstInt(
            in: normalized,
            patterns: [
                #"Grado\s+de\s+Obesidad[^\d]{0,25}(\d{2,3})\s*%"#,
                #"Grado\s+de\s+Obesidad[^\d]{0,25}(\d{2,3})"#,
                #"Obesity\s+Degree[^\d]{0,25}(\d{2,3})"#,
            ],
            validRange: 60...220
        )

        let idealWeight = extractMetricValue(
            lines: lines,
            keywords: ["peso ideal", "target weight"],
            validRange: 35...150
        )
        let weightControl = extractSignedMetricValue(lines: lines, keywords: ["control de peso", "weight control"], validRange: -60...60)
        let fatControl = extractSignedMetricValue(lines: lines, keywords: ["control de grasa", "fat control"], validRange: -60...60)
        let muscleControl = extractSignedMetricValue(lines: lines, keywords: ["control de musculo", "control de músculo", "muscle control"], validRange: -20...40)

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

    // MARK: - Regex, Axis-Filter & Line Matching Helpers

    private static func extractHeightCm(from text: String) -> Double? {
        if let m = firstGroups(in: text, pattern: #"(\d{3}(?:[.,]\d)?)\s*cm"#),
           let raw = m.first,
           let val = Double(raw.replacingOccurrences(of: ",", with: ".")),
           (120...230).contains(val) {
            return val
        }
        return nil
    }

    private static func extractMeasuredDate(from text: String) -> Date? {
        // 1. Formato LookinBody 120: 2026.12.04. 13:22 o 2026.11.04 12:47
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

    /// Detecta líneas de escala de gráficas de barras (ej. "55 70 85 100 115 130..." o "0.0 5.0 10.0 15.0 20.0 25.0...")
    /// para evitar confundir un número de la regla con el resultado real del paciente.
    private static func isAxisScaleLine(_ line: String) -> Bool {
        let nums = allDecimals(in: stripParenthesizedRanges(line))
        guard nums.count >= 4 else { return false }
        var ascendingSteps = 0
        for i in 1..<nums.count {
            if nums[i] > nums[i - 1] { ascendingSteps += 1 }
        }
        return ascendingSteps >= nums.count - 2
    }

    private static func extractMetricValue(
        lines: [String],
        keywords: [String],
        excludeKeywords: [String] = [],
        validRange: ClosedRange<Double>
    ) -> Double? {
        for (idx, line) in lines.enumerated() {
            let fold = foldKey(line)
            guard keywords.contains(where: { fold.contains(foldKey($0)) }) else { continue }
            if excludeKeywords.contains(where: { fold.contains(foldKey($0)) }) { continue }

            let cleaned = stripParenthesizedRanges(line)
            if !isAxisScaleLine(cleaned), let val = firstDecimal(in: cleaned, validRange: validRange) {
                return val
            }

            // Buscar en las siguientes 1–2 líneas (saltando líneas de escala de gráfica)
            for offset in 1...2 where idx + offset < lines.count {
                let nextLine = lines[idx + offset]
                if nextLine.hasPrefix("[COL_") { break }
                let nextCleaned = stripParenthesizedRanges(nextLine)
                if isAxisScaleLine(nextCleaned) { continue }
                if let val = firstDecimal(in: nextCleaned, validRange: validRange) {
                    return val
                }
            }
        }
        return nil
    }

    /// Extrae métricas que viven junto a gráficas de barras (IMC, PGC), ignorando ticks de escala
    /// y eligiendo el candidato más cercano al valor físicamente esperado si está disponible.
    private static func extractBarChartMetric(
        lines: [String],
        keywords: [String],
        excludeKeywords: [String] = [],
        validRange: ClosedRange<Double>,
        expectedValue: Double?,
        tolerance: Double
    ) -> Double? {
        var candidates: [Double] = []
        for (idx, line) in lines.enumerated() {
            let fold = foldKey(line)
            guard keywords.contains(where: { fold.contains(foldKey($0)) }) else { continue }
            if excludeKeywords.contains(where: { fold.contains(foldKey($0)) }) { continue }

            let cleaned = stripParenthesizedRanges(line)
            if !isAxisScaleLine(cleaned) {
                candidates.append(contentsOf: allDecimals(in: cleaned).filter { validRange.contains($0) })
            }
            for offset in 1...2 where idx + offset < lines.count {
                let nextLine = lines[idx + offset]
                if nextLine.hasPrefix("[COL_") { break }
                let nextCleaned = stripParenthesizedRanges(nextLine)
                if isAxisScaleLine(nextCleaned) { continue }
                candidates.append(contentsOf: allDecimals(in: nextCleaned).filter { validRange.contains($0) })
            }
        }

        guard !candidates.isEmpty else { return nil }
        if let exp = expectedValue {
            if let closest = candidates.min(by: { abs($0 - exp) < abs($1 - exp) }),
               abs(closest - exp) <= tolerance {
                return closest
            }
        }
        return candidates.first
    }

    /// Lee el último valor (más a la derecha) en la sección inferior "Historial de Composición Corporal".
    private static func extractHistoryLatest(
        lines: [String],
        labelKeywords: [String],
        validRange: ClosedRange<Double>
    ) -> Double? {
        guard let histStart = lines.firstIndex(where: { foldKey($0).contains("historial de composicion") }) else {
            return nil
        }
        for line in lines[histStart...] {
            let fold = foldKey(line)
            guard labelKeywords.contains(where: { fold.contains(foldKey($0)) }) else { continue }
            let nums = allDecimals(in: line).filter { validRange.contains($0) }
            if let last = nums.last {
                return last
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
            if let match = firstGroups(in: line, pattern: #"([+\-−]?)\s*(\d+(?:[.,]\d+)?)\s*kg"#), match.count >= 2 {
                let sign = match[0].replacingOccurrences(of: "−", with: "-")
                let numStr = match[1].replacingOccurrences(of: ",", with: ".")
                if let val = Double(sign + numStr), validRange.contains(val) {
                    return val
                }
            }
        }
        return nil
    }

    private static func stripParenthesizedRanges(_ line: String) -> String {
        var out = line
        // Quita "(38.8~47.4)", "( 58.6 ~ 79.3 )", "(1~9)" e incluso si falta el paréntesis de cierre por OCR
        let patterns = [
            #"\([^)]*[~–\-][^)]*\)"#,
            #"\(\s*\d+(?:[.,]\d+)?\s*[~–\-]\s*\d+(?:[.,]\d+)?"#,
            #"\d+(?:[.,]\d+)?\s*~\s*\d+(?:[.,]\d+)?"#,
        ]
        for p in patterns {
            if let regex = try? NSRegularExpression(pattern: p) {
                let range = NSRange(out.startIndex..., in: out)
                out = regex.stringByReplacingMatches(in: out, range: range, withTemplate: " ")
            }
        }
        return out
    }

    private static func allDecimals(in text: String) -> [Double] {
        guard let regex = try? NSRegularExpression(pattern: #"(?<![\d.])(\d{1,3}(?:[.,]\d{1,2})?)(?![\d.])"#) else {
            return []
        }
        let range = NSRange(text.startIndex..., in: text)
        var out: [Double] = []
        for match in regex.matches(in: text, range: range) {
            guard match.numberOfRanges > 1, let r = Range(match.range(at: 1), in: text) else { continue }
            let raw = String(text[r]).replacingOccurrences(of: ",", with: ".")
            if let v = Double(raw) {
                out.append(v)
            }
        }
        return out
    }

    private static func firstDecimal(in text: String, validRange: ClosedRange<Double>) -> Double? {
        allDecimals(in: text).first { validRange.contains($0) }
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
