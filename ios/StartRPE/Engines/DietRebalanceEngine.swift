import Foundation

enum DietBalanceStatus: String {
    case onTrack
    case adjustMeals
    case overBudget
}

struct MealTrimSuggestion: Identifiable, Hashable {
    let id: String
    let mealName: String
    let fatEqTrim: Int
    let carbEqTrim: Int
    let proteinEqCredit: Int
    let detail: String
}

struct DietRebalanceReport {
    let status: DietBalanceStatus
    let targetKcal: Int
    let targetProtein: Int
    let targetCarbs: Int
    let targetFat: Int

    let extraFoods: [ExtraFoodEntry]
    let extraKcal: Int
    let extraProtein: Int
    let extraCarbs: Int
    let extraFat: Int

    let planConsumedKcal: Int
    let planConsumedProtein: Int
    let planConsumedCarbs: Int
    let planConsumedFat: Int

    var totalConsumedKcal: Int { planConsumedKcal + extraKcal }
    var totalConsumedProtein: Int { planConsumedProtein + extraProtein }
    var totalConsumedCarbs: Int { planConsumedCarbs + extraCarbs }
    var totalConsumedFat: Int { planConsumedFat + extraFat }

    var remainingKcal: Int { targetKcal - totalConsumedKcal }
    var remainingProtein: Int { targetProtein - totalConsumedProtein }
    var remainingCarbs: Int { targetCarbs - totalConsumedCarbs }
    var remainingFat: Int { targetFat - totalConsumedFat }

    let pendingMealsCount: Int
    let fatGramsToTrim: Int
    let fatEqToTrim: Int
    let carbsGramsToTrim: Int
    let carbEqToTrim: Int
    let proteinEqCredit: Int
    let overflowKcal: Int
    let suggestedZone2Minutes: Int?

    let headline: String
    let proteinGuidance: String
    let fatGuidance: String
    let carbGuidance: String
    let mealAdjustments: [MealTrimSuggestion]
    let softRecoveryTip: String?
}

enum ExtraFoodCategory: String, CaseIterable, Identifiable {
    case taqueria = "Taquería"
    case restaurantes = "Restaurantes"
    case cafePan = "Café y Pan"
    case snacks = "Snacks / OXXO"
    case bebidas = "Bebidas"

    var id: String { rawValue }
}

struct ExtraFoodPreset: Identifiable, Hashable {
    let id: String
    let category: ExtraFoodCategory
    let name: String
    let portionHint: String
    let calories: Int
    let proteinGrams: Int
    let carbsGrams: Int
    let fatGrams: Int
}

enum DietRebalanceEngine {
    /// Catálogo mexicano offline (62 platillos cotidianos por pieza o porción visual SMAE / FatSecret MX).
    static let quickPresets: [ExtraFoodPreset] = [
        // MARK: Taquería y Antojitos
        ExtraFoodPreset(id: "taco-pastor-1", category: .taqueria, name: "Taco al pastor", portionHint: "1 pieza", calories: 145, proteinGrams: 8, carbsGrams: 13, fatGrams: 6),
        ExtraFoodPreset(id: "taco-pastor-3", category: .taqueria, name: "Tacos al pastor (3 pzs)", portionHint: "3 piezas", calories: 435, proteinGrams: 24, carbsGrams: 39, fatGrams: 18),
        ExtraFoodPreset(id: "taco-asada-1", category: .taqueria, name: "Taco de carne asada", portionHint: "1 pieza", calories: 155, proteinGrams: 11, carbsGrams: 13, fatGrams: 6),
        ExtraFoodPreset(id: "taco-suadero-1", category: .taqueria, name: "Taco de suadero / carnitas", portionHint: "1 pieza", calories: 185, proteinGrams: 9, carbsGrams: 13, fatGrams: 10),
        ExtraFoodPreset(id: "taco-barbacoa-1", category: .taqueria, name: "Taco de barbacoa / birria", portionHint: "1 pieza", calories: 175, proteinGrams: 11, carbsGrams: 13, fatGrams: 8),
        ExtraFoodPreset(id: "taco-pescado-1", category: .taqueria, name: "Taco de pescado capeado", portionHint: "1 pieza", calories: 220, proteinGrams: 11, carbsGrams: 20, fatGrams: 11),
        ExtraFoodPreset(id: "gringa-pastor", category: .taqueria, name: "Gringa al pastor", portionHint: "1 pieza (harina + queso)", calories: 390, proteinGrams: 20, carbsGrams: 28, fatGrams: 22),
        ExtraFoodPreset(id: "quesadilla-comal", category: .taqueria, name: "Quesadilla de queso (comal)", portionHint: "1 pieza", calories: 210, proteinGrams: 9, carbsGrams: 18, fatGrams: 11),
        ExtraFoodPreset(id: "quesadilla-frita", category: .taqueria, name: "Quesadilla frita / Gordita", portionHint: "1 pieza", calories: 330, proteinGrams: 10, carbsGrams: 28, fatGrams: 19),
        ExtraFoodPreset(id: "chilaquiles-pollo", category: .taqueria, name: "Chilaquiles con pollo y crema", portionHint: "1 plato mediano", calories: 560, proteinGrams: 28, carbsGrams: 52, fatGrams: 26),
        ExtraFoodPreset(id: "chilaquiles-huevo", category: .taqueria, name: "Chilaquiles con 2 huevos", portionHint: "1 plato mediano", calories: 530, proteinGrams: 20, carbsGrams: 50, fatGrams: 27),
        ExtraFoodPreset(id: "enchiladas-suizas", category: .taqueria, name: "Enchiladas suizas (3 pzs)", portionHint: "1 orden", calories: 590, proteinGrams: 29, carbsGrams: 46, fatGrams: 32),
        ExtraFoodPreset(id: "pozole", category: .taqueria, name: "Pozole rojo/blanco con carne", portionHint: "1 plato grande", calories: 420, proteinGrams: 28, carbsGrams: 44, fatGrams: 14),
        ExtraFoodPreset(id: "tamal", category: .taqueria, name: "Tamal verde / rojo / dulce", portionHint: "1 pieza", calories: 350, proteinGrams: 9, carbsGrams: 40, fatGrams: 17),
        ExtraFoodPreset(id: "torta-milanesa", category: .taqueria, name: "Torta de milanesa / pierna", portionHint: "1 pieza completa", calories: 640, proteinGrams: 32, carbsGrams: 64, fatGrams: 28),
        ExtraFoodPreset(id: "molletes", category: .taqueria, name: "Molletes con queso y frijol", portionHint: "2 mitades", calories: 410, proteinGrams: 16, carbsGrams: 48, fatGrams: 16),
        ExtraFoodPreset(id: "burrito-asada", category: .taqueria, name: "Burrito de asada / pollo", portionHint: "1 pieza grande", calories: 560, proteinGrams: 30, carbsGrams: 56, fatGrams: 23),

        // MARK: Restaurantes y Fast Food
        ExtraFoodPreset(id: "burger-sencilla", category: .restaurantes, name: "Hamburguesa sencilla c/queso", portionHint: "1 pieza", calories: 560, proteinGrams: 28, carbsGrams: 44, fatGrams: 30),
        ExtraFoodPreset(id: "burger-doble", category: .restaurantes, name: "Hamburguesa doble c/tocino", portionHint: "1 pieza", calories: 820, proteinGrams: 44, carbsGrams: 48, fatGrams: 49),
        ExtraFoodPreset(id: "papas-medianas", category: .restaurantes, name: "Papas fritas medianas", portionHint: "1 orden (~115 g)", calories: 340, proteinGrams: 4, carbsGrams: 43, fatGrams: 17),
        ExtraFoodPreset(id: "pizza-1", category: .restaurantes, name: "Pizza pepperoni / queso", portionHint: "1 rebanada grande", calories: 280, proteinGrams: 12, carbsGrams: 30, fatGrams: 12),
        ExtraFoodPreset(id: "alitas-6", category: .restaurantes, name: "Alitas BBQ / Buffalo (6 pzs)", portionHint: "6 piezas", calories: 490, proteinGrams: 36, carbsGrams: 14, fatGrams: 32),
        ExtraFoodPreset(id: "boneless-6", category: .restaurantes, name: "Boneless empanizados (6 pzs)", portionHint: "6 piezas + salsa", calories: 540, proteinGrams: 30, carbsGrams: 38, fatGrams: 29),
        ExtraFoodPreset(id: "sushi-natural", category: .restaurantes, name: "Sushi roll natural (10 pzs)", portionHint: "1 rollo sin empanizar", calories: 390, proteinGrams: 19, carbsGrams: 56, fatGrams: 9),
        ExtraFoodPreset(id: "sushi-empanizado", category: .restaurantes, name: "Sushi roll empanizado (10 pzs)", portionHint: "1 rollo c/philadelphia", calories: 540, proteinGrams: 20, carbsGrams: 64, fatGrams: 22),
        ExtraFoodPreset(id: "ramen", category: .restaurantes, name: "Ramen con cerdo/pollo y huevo", portionHint: "1 bowl completo", calories: 620, proteinGrams: 30, carbsGrams: 68, fatGrams: 24),
        ExtraFoodPreset(id: "subway-15", category: .restaurantes, name: "Subway 15 cm pollo / pavo", portionHint: "15 cm sin aderezo cremoso", calories: 340, proteinGrams: 24, carbsGrams: 44, fatGrams: 7),
        ExtraFoodPreset(id: "ensalada-cesar", category: .restaurantes, name: "Ensalada César con pollo", portionHint: "1 plato c/aderezo", calories: 440, proteinGrams: 32, carbsGrams: 18, fatGrams: 26),
        ExtraFoodPreset(id: "pasta-alfredo", category: .restaurantes, name: "Pasta Alfredo / Boloñesa", portionHint: "1 plato restaurante", calories: 650, proteinGrams: 24, carbsGrams: 74, fatGrams: 28),
        ExtraFoodPreset(id: "corte-arrachera", category: .restaurantes, name: "Arrachera / Rib Eye asado", portionHint: "200 g cocidos", calories: 460, proteinGrams: 48, carbsGrams: 2, fatGrams: 28),
        ExtraFoodPreset(id: "ceviche-aguachile", category: .restaurantes, name: "Ceviche / Aguachile (c/2 tostadas)", portionHint: "1 orden", calories: 320, proteinGrams: 28, carbsGrams: 28, fatGrams: 10),
        ExtraFoodPreset(id: "hotdog", category: .restaurantes, name: "Hot dog con tocino y aderezos", portionHint: "1 pieza", calories: 380, proteinGrams: 13, carbsGrams: 32, fatGrams: 22),

        // MARK: Cafetería y Panadería
        ExtraFoodPreset(id: "latte-entera", category: .cafePan, name: "Latte / Capuchino leche entera", portionHint: "Grande 470 ml", calories: 190, proteinGrams: 9, carbsGrams: 18, fatGrams: 9),
        ExtraFoodPreset(id: "latte-almendra", category: .cafePan, name: "Latte leche almendra / light", portionHint: "Grande 470 ml", calories: 95, proteinGrams: 4, carbsGrams: 10, fatGrams: 4),
        ExtraFoodPreset(id: "frappuccino", category: .cafePan, name: "Frappuccino / Mocha con crema", portionHint: "Grande 470 ml", calories: 380, proteinGrams: 5, carbsGrams: 58, fatGrams: 14),
        ExtraFoodPreset(id: "matcha-latte", category: .cafePan, name: "Matcha / Chai Latte endulzado", portionHint: "Grande 470 ml", calories: 240, proteinGrams: 8, carbsGrams: 38, fatGrams: 6),
        ExtraFoodPreset(id: "concha", category: .cafePan, name: "Concha / Pan dulce promedio", portionHint: "1 pieza", calories: 310, proteinGrams: 6, carbsGrams: 46, fatGrams: 11),
        ExtraFoodPreset(id: "croissant", category: .cafePan, name: "Croissant / Chocolatín", portionHint: "1 pieza", calories: 340, proteinGrams: 6, carbsGrams: 38, fatGrams: 18),
        ExtraFoodPreset(id: "dona", category: .cafePan, name: "Dona glaseada / chocolate", portionHint: "1 pieza", calories: 270, proteinGrams: 4, carbsGrams: 34, fatGrams: 14),
        ExtraFoodPreset(id: "galleta-chispas", category: .cafePan, name: "Galleta grande chispas choc.", portionHint: "1 pieza (70 g)", calories: 320, proteinGrams: 4, carbsGrams: 44, fatGrams: 15),
        ExtraFoodPreset(id: "pastel-pay", category: .cafePan, name: "Pastel / Cheesecake / Pay", portionHint: "1 rebanada", calories: 390, proteinGrams: 6, carbsGrams: 42, fatGrams: 22),
        ExtraFoodPreset(id: "helado-bola", category: .cafePan, name: "Helado cremoso (1 bola)", portionHint: "1 bola (~100 g)", calories: 220, proteinGrams: 4, carbsGrams: 26, fatGrams: 11),
        ExtraFoodPreset(id: "churros-3", category: .cafePan, name: "Churros con azúcar (3 pzs)", portionHint: "3 piezas", calories: 350, proteinGrams: 4, carbsGrams: 44, fatGrams: 18),

        // MARK: Snacks / OXXO / Súper
        ExtraFoodPreset(id: "sabritas-ind", category: .snacks, name: "Papas / Sabritas / Doritos bolsa", portionHint: "1 bolsa individual (45–55 g)", calories: 270, proteinGrams: 3, carbsGrams: 28, fatGrams: 16),
        ExtraFoodPreset(id: "cacahuates-jap", category: .snacks, name: "Cacahuates japoneses / salados", portionHint: "1 bolsita (50 g)", calories: 275, proteinGrams: 10, carbsGrams: 19, fatGrams: 18),
        ExtraFoodPreset(id: "barra-proteina", category: .snacks, name: "Barra de proteína (Quest/Barebells)", portionHint: "1 barra", calories: 200, proteinGrams: 20, carbsGrams: 18, fatGrams: 7),
        ExtraFoodPreset(id: "barra-granola", category: .snacks, name: "Barra de granola / cereal", portionHint: "1 barra", calories: 160, proteinGrams: 3, carbsGrams: 26, fatGrams: 5),
        ExtraFoodPreset(id: "yoghurt-oikos", category: .snacks, name: "Yoghurt griego Oikos / Chobani", portionHint: "1 vaso (150 g)", calories: 130, proteinGrams: 13, carbsGrams: 12, fatGrams: 3),
        ExtraFoodPreset(id: "chocolate-barra", category: .snacks, name: "Chocolate (Snickers / KitKat)", portionHint: "1 barra estándar", calories: 250, proteinGrams: 4, carbsGrams: 33, fatGrams: 12),
        ExtraFoodPreset(id: "esquite", category: .snacks, name: "Esquite / Elote c/mayo y queso", portionHint: "1 vaso mediano", calories: 290, proteinGrams: 7, carbsGrams: 34, fatGrams: 14),
        ExtraFoodPreset(id: "nueces-puno", category: .snacks, name: "Almendras / Nueces / Pistaches", portionHint: "1 puño (30 g)", calories: 180, proteinGrams: 6, carbsGrams: 6, fatGrams: 15),
        ExtraFoodPreset(id: "palomitas-cine", category: .snacks, name: "Palomitas mantequilla (cine med.)", portionHint: "1 bolsa mediana", calories: 480, proteinGrams: 6, carbsGrams: 56, fatGrams: 26),
        ExtraFoodPreset(id: "guacamole-totopos", category: .snacks, name: "Guacamole con totopos (porción)", portionHint: "½ taza + 15 totopos", calories: 330, proteinGrams: 4, carbsGrams: 28, fatGrams: 22),

        // MARK: Bebidas y Alcohol
        ExtraFoodPreset(id: "cerveza-reg", category: .bebidas, name: "Cerveza regular", portionHint: "1 lata / media (355 ml)", calories: 145, proteinGrams: 1, carbsGrams: 12, fatGrams: 0),
        ExtraFoodPreset(id: "cerveza-light", category: .bebidas, name: "Cerveza light / Ultra", portionHint: "1 lata (355 ml)", calories: 95, proteinGrams: 1, carbsGrams: 4, fatGrams: 0),
        ExtraFoodPreset(id: "tequila-shot", category: .bebidas, name: "Tequila / Mezcal / Vodka / Whisky", portionHint: "1 caballito (45 ml)", calories: 100, proteinGrams: 0, carbsGrams: 0, fatGrams: 0),
        ExtraFoodPreset(id: "paloma-cuba", category: .bebidas, name: "Paloma / Cuba / Gin Tonic", portionHint: "1 trago con mezclador", calories: 185, proteinGrams: 0, carbsGrams: 22, fatGrams: 0),
        ExtraFoodPreset(id: "vino-copa", category: .bebidas, name: "Copa de vino tinto / blanco", portionHint: "1 copa (150 ml)", calories: 125, proteinGrams: 0, carbsGrams: 4, fatGrams: 0),
        ExtraFoodPreset(id: "michelada", category: .bebidas, name: "Michelada / Clamato preparado", portionHint: "1 tarro 500 ml", calories: 230, proteinGrams: 2, carbsGrams: 24, fatGrams: 0),
        ExtraFoodPreset(id: "refresco", category: .bebidas, name: "Refresco regular (Coca/Sprite)", portionHint: "1 lata 355 ml", calories: 145, proteinGrams: 0, carbsGrams: 37, fatGrams: 0),
        ExtraFoodPreset(id: "agua-fresca", category: .bebidas, name: "Agua fresca endulzada (horchata/jam.)", portionHint: "1 vaso 500 ml", calories: 170, proteinGrams: 1, carbsGrams: 40, fatGrams: 1),
        ExtraFoodPreset(id: "scoop-proteina", category: .bebidas, name: "Scoop proteína extra", portionHint: "1 medida", calories: 125, proteinGrams: 25, carbsGrams: 3, fatGrams: 1),
    ]

    /// Estima calorías y macros de una comida del plan usando equivalentes SMAE cuando existen,
    /// o reparto proporcional de las metas diarias del plan.
    static func estimateMealMacros(_ meal: DietMeal, in plan: DietPlan) -> (kcal: Int, p: Int, c: Int, f: Int) {
        if let eq = meal.equivalents,
           (eq.vegetables ?? 0) + (eq.fruits ?? 0) + (eq.cereals ?? 0) + (eq.protein ?? 0) + (eq.fats ?? 0) > 0 {
            let v = eq.vegetables ?? 0
            let fr = eq.fruits ?? 0
            let ce = eq.cereals ?? 0
            let pr = eq.protein ?? 0
            let fa = eq.fats ?? 0

            let p = v * 2 + ce * 2 + pr * 7
            let c = v * 4 + fr * 15 + ce * 15
            let f = Int((Double(pr) * 2.0 + Double(fa) * 5.0).rounded())
            let kcal = v * 25 + fr * 60 + ce * 70 + pr * 55 + fa * 45
            return (kcal, p, c, f)
        }

        let count = max(1, plan.meals.count)
        let targetKcal = plan.targetCalories ?? 2000
        let targetP = plan.proteinGrams ?? 160
        let targetC = plan.carbsGrams ?? 180
        let targetF = plan.fatGrams ?? 65
        return (targetKcal / count, targetP / count, targetC / count, targetF / count)
    }

    static func evaluate(
        plan: DietPlan,
        entry: DailyHealthRecord?,
        latestInBody: InBodyScan? = nil
    ) -> DietRebalanceReport {
        let targetKcal = plan.targetCalories ?? 2000
        let targetP = plan.proteinGrams ?? 160
        let targetC = plan.carbsGrams ?? max(60, (targetKcal - targetP * 4 - 65 * 9) / 4)
        let targetF = plan.fatGrams ?? 65

        let extras = entry?.loggedExtraFoods ?? []
        let extraKcal = extras.reduce(0) { $0 + $1.calories }
        let extraP = extras.reduce(0) { $0 + $1.proteinGrams }
        let extraC = extras.reduce(0) { $0 + $1.carbsGrams }
        let extraF = extras.reduce(0) { $0 + $1.fatGrams }

        let completedIds = Set(entry?.completedMealIds ?? [])
        var doneKcal = 0
        var doneP = 0
        var doneC = 0
        var doneF = 0
        var pendingMeals: [DietMeal] = []

        for meal in plan.meals {
            if completedIds.contains(meal.id) {
                let m = estimateMealMacros(meal, in: plan)
                doneKcal += m.kcal
                doneP += m.p
                doneC += m.c
                doneF += m.f
            } else {
                pendingMeals.append(meal)
            }
        }

        // Macros planeados que aún faltan en el día
        var pendingPlanKcal = 0
        var pendingPlanF = 0
        var pendingPlanC = 0
        for meal in pendingMeals {
            let m = estimateMealMacros(meal, in: plan)
            pendingPlanKcal += m.kcal
            pendingPlanF += m.f
            pendingPlanC += m.c
        }

        let totalConsumedKcal = doneKcal + extraKcal
        let remainingKcal = targetKcal - totalConsumedKcal

        // Sin comidas extra registradas: estado limpio en rango
        if extras.isEmpty {
            return DietRebalanceReport(
                status: .onTrack,
                targetKcal: targetKcal,
                targetProtein: targetP,
                targetCarbs: targetC,
                targetFat: targetF,
                extraFoods: [],
                extraKcal: 0,
                extraProtein: 0,
                extraCarbs: 0,
                extraFat: 0,
                planConsumedKcal: doneKcal,
                planConsumedProtein: doneP,
                planConsumedCarbs: doneC,
                planConsumedFat: doneF,
                pendingMealsCount: pendingMeals.count,
                fatGramsToTrim: 0,
                fatEqToTrim: 0,
                carbsGramsToTrim: 0,
                carbEqToTrim: 0,
                proteinEqCredit: 0,
                overflowKcal: 0,
                suggestedZone2Minutes: nil,
                headline: "Sin comidas fuera de plan hoy · Sigue tus equivalentes normales.",
                proteinGuidance: "Meta proteica intacta: \(targetP) g/día.",
                fatGuidance: "Grasas dentro de rango (\(targetF) g/día).",
                carbGuidance: "Carbohidratos dentro de rango (\(targetC) g/día).",
                mealAdjustments: [],
                softRecoveryTip: nil
            )
        }

        // Cuánto debemos absorber de las comidas pendientes para mantenernos en rango:
        // Regla deportiva:
        // 1) Proteína se protege al máximo (solo se acredita si el extra trajo >= 12g proteína de calidad).
        // 2) Primero absorbemos grasas (5 g = 1 eq G = 45 kcal) y carbohidratos (15 g = 1 eq C = 70 kcal).
        let proteinEqCredit = extraP >= 12 ? min(6, Int((Double(extraP) / 7.0).rounded())) : 0
        let fatGramsToTrim = min(extraF, max(0, pendingPlanF))
        let fatEqToTrim = fatGramsToTrim >= 3 ? max(1, Int((Double(fatGramsToTrim) / 5.0).rounded())) : 0

        // Calorías aún por compensar tras descontar la grasa y proteína acreditada
        let kcalCoveredByFat = fatGramsToTrim * 9
        let kcalCoveredByProtein = proteinEqCredit * 35
        let kcalLeftForCarbs = max(0, extraKcal - kcalCoveredByFat - kcalCoveredByProtein)
        let desiredCarbGrams = max(extraC, kcalLeftForCarbs / 4)
        let carbsGramsToTrim = min(desiredCarbGrams, max(0, pendingPlanC))
        let carbEqToTrim = carbsGramsToTrim >= 8 ? max(1, Int((Double(carbsGramsToTrim) / 15.0).rounded())) : 0

        let absorbedKcal = fatGramsToTrim * 9 + carbsGramsToTrim * 4 + kcalCoveredByProtein
        let overflowKcal = max(0, max(extraKcal - absorbedKcal, -remainingKcal))

        // Distribuir los recortes de equivalentes SMAE entre las comidas pendientes reales del plan
        var remFatEq = fatEqToTrim
        var remCarbEq = carbEqToTrim
        var remProtEq = proteinEqCredit
        var mealAdjustments: [MealTrimSuggestion] = []

        // Priorizar comidas con más grasas y cereales (ej. Comida y Cena)
        let orderedPending = pendingMeals.sorted { a, b in
            let scoreA = (a.equivalents?.fats ?? 0) * 2 + (a.equivalents?.cereals ?? 0)
            let scoreB = (b.equivalents?.fats ?? 0) * 2 + (b.equivalents?.cereals ?? 0)
            return scoreA > scoreB
        }

        for meal in orderedPending {
            guard remFatEq > 0 || remCarbEq > 0 || remProtEq > 0 else { break }
            let availF = meal.equivalents?.fats ?? (pendingMeals.count <= 2 ? 2 : 1)
            let availC = (meal.equivalents?.cereals ?? 0) + (meal.equivalents?.fruits ?? 0)
            let effectiveAvailC = availC > 0 ? availC : 2
            let availP = max(0, (meal.equivalents?.protein ?? 3) - 2) // Nunca dejar una comida sin proteína base

            let cutF = min(remFatEq, availF)
            let cutC = min(remCarbEq, effectiveAvailC)
            let cutP = min(remProtEq, availP)

            if cutF > 0 || cutC > 0 || cutP > 0 {
                remFatEq -= cutF
                remCarbEq -= cutC
                remProtEq -= cutP

                var parts: [String] = []
                if cutF > 0 {
                    parts.append("−\(cutF) eq G (~\(cutF * 5) g grasa: aceite/aguacate/nueces)")
                }
                if cutC > 0 {
                    parts.append("−\(cutC) eq C (~\(cutC * 15) g carbs: tortillas/arroz/camote)")
                }
                if cutP > 0 {
                    parts.append("−\(cutP) eq P (~\(cutP * 30) g pollo/pescado ya cubiertos)")
                }
                mealAdjustments.append(
                    MealTrimSuggestion(
                        id: meal.id,
                        mealName: meal.name,
                        fatEqTrim: cutF,
                        carbEqTrim: cutC,
                        proteinEqCredit: cutP,
                        detail: parts.joined(separator: " · ")
                    )
                )
            }
        }

        // Guías claras por macronutriente
        let mmeTag = latestInBody.map { String(format: " (protege tus %.1f kg MME)", $0.skeletalMuscleMassKg) } ?? ""
        let remainingProtAfterExtra = max(0, targetP - (doneP + extraP))
        let proteinGuidance: String = {
            if proteinEqCredit > 0 {
                return "La comida extra aportó \(extraP) g de proteína (~\(proteinEqCredit) eq P). Te faltan ~\(remainingProtAfterExtra) g hoy; puedes restar ~\(proteinEqCredit * 30) g de carne/pollo en tus comidas restantes."
            }
            return "NO recortes proteína\(mmeTag). Aún necesitas ~\(remainingProtAfterExtra) g hoy: elige fuentes muy magras (claras, pechuga, pescado blanco, atún en agua o proteína SF)."
        }()

        let fatGuidance: String = {
            let remainingFatToday = targetF - (doneF + extraF)
            if remainingFatToday <= 0 {
                return "Excediste tu meta de grasa por +\(abs(remainingFatToday)) g. Cocina sin aceite añadido, evita aguacate/nueces hoy y usa proteína magra."
            } else if fatEqToTrim > 0 {
                return "Recorta ~\(fatGramsToTrim) g de grasa (~\(fatEqToTrim) eq G: quita \(fatEqToTrim) cdita(s) de aceite o lunitas de aguacate). Te quedan \(remainingFatToday) g de grasa hoy."
            }
            return "Grasas bajo control: aún tienes \(remainingFatToday) g disponibles hoy."
        }()

        let carbGuidance: String = {
            let remainingCarbsToday = targetC - (doneC + extraC)
            if remainingCarbsToday <= 0 {
                return "Carbohidratos al límite (+\(abs(remainingCarbsToday)) g). En las comidas restantes prioriza proteína + vegetales verdes libres (sin arroz/tortillas)."
            } else if carbEqToTrim > 0 {
                return "Recorta ~\(carbsGramsToTrim) g de carbohidratos (~\(carbEqToTrim) eq C: quita \(carbEqToTrim) tortilla(s) o porción de arroz/camote). Mantén tus vegetales libres para saciedad."
            }
            return "Carbohidratos en rango: te quedan ~\(remainingCarbsToday) g hoy."
        }()

        let status: DietBalanceStatus
        let headline: String
        let suggestedZone2Minutes: Int?
        let softRecoveryTip: String?

        if remainingKcal < -120 || overflowKcal >= 180 {
            status = .overBudget
            let excess = max(overflowKcal, abs(min(0, remainingKcal)))
            let mins = max(15, min(60, Int((Double(excess) / 8.0).rounded())))
            suggestedZone2Minutes = mins
            headline = "+\(extraKcal) kcal extra · Sobran ~\(excess) kcal por compensar"
            softRecoveryTip = "No pases hambre ni sacrifiques proteína hoy: puedes compensar ~\(excess) kcal con \(mins) min de Caminata Zona 2 (o repartiendo −\(excess / 2) kcal hoy y −\(excess / 2) kcal mañana en grasas/carbs)."
        } else {
            status = .adjustMeals
            suggestedZone2Minutes = nil
            if pendingMeals.isEmpty {
                headline = "+\(extraKcal) kcal extra · Sin comidas pendientes hoy"
                softRecoveryTip = "Como ya completaste tus comidas del día, simplemente recorta 1–2 eq de grasa/cereal mañana o añade 20 min de caminata Zona 2."
            } else {
                headline = "+\(extraKcal) kcal extra · Ajustable hoy en tus \(pendingMeals.count) comida(s) restante(s)"
                softRecoveryTip = nil
            }
        }

        return DietRebalanceReport(
            status: status,
            targetKcal: targetKcal,
            targetProtein: targetP,
            targetCarbs: targetC,
            targetFat: targetF,
            extraFoods: extras,
            extraKcal: extraKcal,
            extraProtein: extraP,
            extraCarbs: extraC,
            extraFat: extraF,
            planConsumedKcal: doneKcal,
            planConsumedProtein: doneP,
            planConsumedCarbs: doneC,
            planConsumedFat: doneF,
            pendingMealsCount: pendingMeals.count,
            fatGramsToTrim: fatGramsToTrim,
            fatEqToTrim: fatEqToTrim,
            carbsGramsToTrim: carbsGramsToTrim,
            carbEqToTrim: carbEqToTrim,
            proteinEqCredit: proteinEqCredit,
            overflowKcal: overflowKcal,
            suggestedZone2Minutes: suggestedZone2Minutes,
            headline: headline,
            proteinGuidance: proteinGuidance,
            fatGuidance: fatGuidance,
            carbGuidance: carbGuidance,
            mealAdjustments: mealAdjustments,
            softRecoveryTip: softRecoveryTip
        )
    }
}
