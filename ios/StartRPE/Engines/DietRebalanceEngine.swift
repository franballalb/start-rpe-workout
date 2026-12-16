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

struct ExtraFoodPreset: Identifiable, Hashable {
    let id: String
    let name: String
    let calories: Int
    let proteinGrams: Int
    let carbsGrams: Int
    let fatGrams: Int
}

enum DietRebalanceEngine {
    /// Presets cotidianos en México (100% editables antes de guardar).
    static let quickPresets: [ExtraFoodPreset] = [
        ExtraFoodPreset(id: "tacos-pastor", name: "Tacos al pastor (3 pzs)", calories: 420, proteinGrams: 24, carbsGrams: 38, fatGrams: 18),
        ExtraFoodPreset(id: "latte", name: "Latte / Capuchino entero", calories: 180, proteinGrams: 8, carbsGrams: 18, fatGrams: 8),
        ExtraFoodPreset(id: "pan-dulce", name: "Pan dulce / Galleta", calories: 310, proteinGrams: 5, carbsGrams: 45, fatGrams: 12),
        ExtraFoodPreset(id: "burger", name: "Hamburguesa sencilla", calories: 580, proteinGrams: 28, carbsGrams: 44, fatGrams: 32),
        ExtraFoodPreset(id: "pizza", name: "Pizza (2 rebanadas)", calories: 540, proteinGrams: 22, carbsGrams: 58, fatGrams: 24),
        ExtraFoodPreset(id: "cerveza", name: "Cerveza (1 lata 355 ml)", calories: 145, proteinGrams: 1, carbsGrams: 12, fatGrams: 0),
        ExtraFoodPreset(id: "sushi", name: "Sushi roll (10 pzs)", calories: 460, proteinGrams: 20, carbsGrams: 62, fatGrams: 14),
        ExtraFoodPreset(id: "helado", name: "Helado / Postre", calories: 280, proteinGrams: 4, carbsGrams: 36, fatGrams: 14),
        ExtraFoodPreset(id: "papas", name: "Papas fritas medianas", calories: 340, proteinGrams: 4, carbsGrams: 42, fatGrams: 17),
        ExtraFoodPreset(id: "proteina-extra", name: "Scoop proteína extra", calories: 125, proteinGrams: 25, carbsGrams: 3, fatGrams: 1),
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
