import Foundation
import ImageIO
import Vision
#if canImport(UIKit)
import UIKit
#endif

struct FoodSearchResult: Identifiable, Hashable {
    let id: String
    let barcode: String?
    let name: String
    let brand: String?
    let servingLabel: String
    let calories: Int
    let proteinGrams: Int
    let carbsGrams: Int
    let fatGrams: Int
    let caloriesPer100g: Int?
    let proteinPer100g: Int?
    let carbsPer100g: Int?
    let fatPer100g: Int?

    var displayTitle: String {
        if let brand, !brand.isEmpty, !name.lowercased().contains(brand.lowercased()) {
            return "\(name) (\(brand))"
        }
        return name
    }
}

enum OpenFoodFactsError: LocalizedError {
    case invalidQuery
    case productNotFound
    case networkFailure
    case emptyLabelOCR

    var errorDescription: String? {
        switch self {
        case .invalidQuery:
            return "Escribe un producto o código de barras válido."
        case .productNotFound:
            return "Producto no encontrado en Open Food Facts. Puedes escanear la tabla nutrimental con foto o capturarlo manual."
        case .networkFailure:
            return "No se pudo consultar Open Food Facts. Revisa tu conexión a internet."
        case .emptyLabelOCR:
            return "No se detectaron calorías ni macros legibles en la etiqueta."
        }
    }
}

enum OpenFoodFactsService {
    private static let userAgent = "StartRPE-iOS/1.0 (https://github.com/franballalb/start-rpe-workout)"

    // MARK: - 1. Búsqueda por código de barras (MX -> World fallback, 100% gratis sin API key)

    static func lookupBarcode(_ rawCode: String) async throws -> FoodSearchResult {
        let code = rawCode.filter(\.isNumber)
        guard code.count >= 6 else { throw OpenFoodFactsError.invalidQuery }

        let endpoints = [
            "https://mx.openfoodfacts.org/api/v2/product/\(code).json?fields=code,product_name,product_name_es,brands,serving_size,serving_quantity,nutriments",
            "https://world.openfoodfacts.org/api/v2/product/\(code).json?fields=code,product_name,product_name_es,brands,serving_size,serving_quantity,nutriments",
        ]

        for urlString in endpoints {
            guard let url = URL(string: urlString) else { continue }
            var req = URLRequest(url: url, timeoutInterval: 10)
            req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
            req.setValue("application/json", forHTTPHeaderField: "Accept")

            let (data, _) = try await URLSession.shared.data(for: req)
            if let parsed = parseSingleProductResponse(data: data, fallbackBarcode: code) {
                return parsed
            }
        }
        throw OpenFoodFactsError.productNotFound
    }

    // MARK: - 2. Búsqueda por texto en Open Food Facts México

    static func search(query: String) async throws -> [FoodSearchResult] {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 2 else { throw OpenFoodFactsError.invalidQuery }

        guard var comps = URLComponents(string: "https://mx.openfoodfacts.org/cgi/search.pl") else {
            throw OpenFoodFactsError.invalidQuery
        }
        comps.queryItems = [
            URLQueryItem(name: "search_terms", value: trimmed),
            URLQueryItem(name: "search_simple", value: "1"),
            URLQueryItem(name: "action", value: "process"),
            URLQueryItem(name: "json", value: "1"),
            URLQueryItem(name: "page_size", value: "18"),
            URLQueryItem(name: "fields", value: "code,product_name,product_name_es,brands,serving_size,serving_quantity,nutriments"),
        ]
        guard let url = comps.url else { throw OpenFoodFactsError.invalidQuery }

        var req = URLRequest(url: url, timeoutInterval: 12)
        req.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        req.setValue("application/json", forHTTPHeaderField: "Accept")

        let (data, _) = try await URLSession.shared.data(for: req)
        return parseSearchResponse(data: data)
    }

    // MARK: - JSON Parsing (defensive against OFF string/number/kJ/status:0 quirks)

    static func parseSingleProductResponse(data: Data, fallbackBarcode: String? = nil) -> FoodSearchResult? {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        // OFF devuelve HTTP 200 incluso con status: 0 cuando no existe el producto
        let status = (root["status"] as? NSNumber)?.intValue ?? 0
        guard status == 1, let product = root["product"] as? [String: Any] else { return nil }
        return parseProductDict(product, fallbackBarcode: fallbackBarcode)
    }

    static func parseSearchResponse(data: Data) -> [FoodSearchResult] {
        guard let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let products = root["products"] as? [[String: Any]] else {
            return []
        }
        var seen = Set<String>()
        var results: [FoodSearchResult] = []
        for p in products {
            guard let item = parseProductDict(p, fallbackBarcode: nil) else { continue }
            let dedupeKey = "\(item.name.lowercased())|\(item.brand?.lowercased() ?? "")"
            if seen.insert(dedupeKey).inserted {
                results.append(item)
            }
        }
        return results
    }

    private static func parseProductDict(_ dict: [String: Any], fallbackBarcode: String?) -> FoodSearchResult? {
        let nameEs = (dict["product_name_es"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        let nameRaw = (dict["product_name"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        let name = (nameEs?.isEmpty == false ? nameEs : nameRaw) ?? ""
        guard !name.isEmpty else { return nil }

        let brand = (dict["brands"] as? String)?
            .components(separatedBy: ",")
            .first?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let code = (dict["code"] as? String) ?? fallbackBarcode
        let servingSizeStr = (dict["serving_size"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        let nutriments = (dict["nutriments"] as? [String: Any]) ?? [:]

        // 100g values
        let kcal100 = numeric(nutriments["energy-kcal_100g"])
            ?? numeric(nutriments["energy-kj_100g"]).map { $0 / 4.184 }
            ?? numeric(nutriments["energy_100g"]).map { $0 > 900 ? $0 / 4.184 : $0 }
        let p100 = numeric(nutriments["proteins_100g"])
        let c100 = numeric(nutriments["carbohydrates_100g"])
        let f100 = numeric(nutriments["fat_100g"])

        // Serving values (preferir porción del empaque cuando exista)
        let kcalServing = numeric(nutriments["energy-kcal_serving"])
            ?? numeric(nutriments["energy-kj_serving"]).map { $0 / 4.184 }
        let pServing = numeric(nutriments["proteins_serving"])
        let cServing = numeric(nutriments["carbohydrates_serving"])
        let fServing = numeric(nutriments["fat_serving"])

        let hasServing = (kcalServing ?? 0) > 0 || (pServing ?? 0) > 0 || (cServing ?? 0) > 0 || (fServing ?? 0) > 0
        let finalP = Int((hasServing ? (pServing ?? 0) : (p100 ?? 0)).rounded())
        let finalC = Int((hasServing ? (cServing ?? 0) : (c100 ?? 0)).rounded())
        let finalF = Int((hasServing ? (fServing ?? 0) : (f100 ?? 0)).rounded())
        let rawKcal = hasServing ? kcalServing : kcal100
        let finalKcal = Int((rawKcal ?? Double(finalP * 4 + finalC * 4 + finalF * 9)).rounded())

        guard finalKcal > 0 || finalP > 0 || finalC > 0 || finalF > 0 else { return nil }

        let label: String
        if hasServing {
            label = (servingSizeStr?.isEmpty == false) ? "Porción (\(servingSizeStr!))" : "Por porción"
        } else {
            label = "Por 100 g/ml"
        }

        return FoodSearchResult(
            id: code ?? "off-\(UUID().uuidString.prefix(8))",
            barcode: code,
            name: name,
            brand: brand?.isEmpty == true ? nil : brand,
            servingLabel: label,
            calories: finalKcal,
            proteinGrams: finalP,
            carbsGrams: finalC,
            fatGrams: finalF,
            caloriesPer100g: kcal100.map { Int($0.rounded()) },
            proteinPer100g: p100.map { Int($0.rounded()) },
            carbsPer100g: c100.map { Int($0.rounded()) },
            fatPer100g: f100.map { Int($0.rounded()) }
        )
    }

    private static func numeric(_ any: Any?) -> Double? {
        if let n = any as? NSNumber { return n.doubleValue }
        if let s = any as? String {
            return Double(s.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: "."))
        }
        return nil
    }

    // MARK: - 3. Escáner local de Declaración Nutrimental (Apple Vision OCR)

    #if canImport(UIKit)
    static func scanNutritionLabel(fromImageData data: Data) async throws -> FoodSearchResult {
        let text = try await InBodyParser.extractText(fromImageData: data)
        return try parseNutritionLabelText(text)
    }
    #endif

    static func parseNutritionLabelText(_ text: String) throws -> FoodSearchResult {
        let normalized = text
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")

        func extract(_ patterns: [String], range: ClosedRange<Double>) -> Double? {
            for p in patterns {
                guard let regex = try? NSRegularExpression(pattern: p, options: [.caseInsensitive]) else { continue }
                let nsRange = NSRange(normalized.startIndex..., in: normalized)
                if let match = regex.firstMatch(in: normalized, range: nsRange),
                   match.numberOfRanges > 1,
                   let r = Range(match.range(at: 1), in: normalized) {
                    let s = String(normalized[r]).replacingOccurrences(of: ",", with: ".")
                    if let v = Double(s), range.contains(v) { return v }
                }
            }
            return nil
        }

        let kcal = extract([
            #"Contenido\s+energ[eé]tico[^\d]{0,30}(?:\d+(?:[.,]\d+)?\s*kJ\s*[/(]?\s*)?(\d{2,4}(?:[.,]\d+)?)\s*kcal"#,
            #"(\d{2,4}(?:[.,]\d+)?)\s*kcal"#,
            #"Calor[ií]as[^\d]{0,18}(\d{2,4})"#,
        ], range: 10...2500)

        let prot = extract([
            #"Prote[ií]nas?[^\d]{0,18}(\d{1,3}(?:[.,]\d+)?)\s*g"#,
            #"Protein[^\d]{0,18}(\d{1,3}(?:[.,]\d+)?)\s*g"#,
        ], range: 0...150)

        let carbs = extract([
            #"Hidratos\s+de\s+carbono(?:\s+disponibles)?[^\d]{0,18}(\d{1,3}(?:[.,]\d+)?)\s*g"#,
            #"Carbohidratos(?:\s+totales)?[^\d]{0,18}(\d{1,3}(?:[.,]\d+)?)\s*g"#,
            #"Total\s+Carbohydrate[^\d]{0,18}(\d{1,3}(?:[.,]\d+)?)\s*g"#,
        ], range: 0...300)

        let fat = extract([
            #"Grasas\s+totales[^\d]{0,18}(\d{1,3}(?:[.,]\d+)?)\s*g"#,
            #"L[ií]pidos[^\d]{0,18}(\d{1,3}(?:[.,]\d+)?)\s*g"#,
            #"Total\s+Fat[^\d]{0,18}(\d{1,3}(?:[.,]\d+)?)\s*g"#,
        ], range: 0...150)

        let p = Int((prot ?? 0).rounded())
        let c = Int((carbs ?? 0).rounded())
        let f = Int((fat ?? 0).rounded())
        let resolvedKcal = Int((kcal ?? Double(p * 4 + c * 4 + f * 9)).rounded())

        guard resolvedKcal > 0 || p > 0 || c > 0 || f > 0 else {
            throw OpenFoodFactsError.emptyLabelOCR
        }

        return FoodSearchResult(
            id: "ocr-label-\(UUID().uuidString.prefix(6))",
            barcode: nil,
            name: "Producto escaneado (Etiqueta)",
            brand: nil,
            servingLabel: "Según etiqueta",
            calories: resolvedKcal,
            proteinGrams: p,
            carbsGrams: c,
            fatGrams: f,
            caloriesPer100g: nil,
            proteinPer100g: nil,
            carbsPer100g: nil,
            fatPer100g: nil
        )
    }
}
