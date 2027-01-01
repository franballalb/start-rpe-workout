import Foundation

enum ReadinessLevel: String {
    case peak
    case ready
    case moderate
    case recover
    case baseline
}

enum VitalStatus: String {
    case optimal
    case normal
    case elevated
    case low
    case noData
}

enum CoachSeverity: String {
    case action
    case warning
    case positive
    case info
}

enum CoachQuickAction: String {
    case activateDeload
    case openDiet
    case openInBody
    case syncHealthKit
}

struct HealthMonitorItem: Identifiable {
    let id: String
    let label: String
    let valueLabel: String
    let baselineLabel: String
    let status: VitalStatus
    let statusLabel: String
}

struct CoachRecommendation: Identifiable {
    let id: String
    let severity: CoachSeverity
    let title: String
    let detail: String
    let quickAction: CoachQuickAction?
    let quickActionLabel: String?
}

struct BevelHealthReport {
    let readinessScore: Int?
    let readinessLevel: ReadinessLevel
    let readinessLabel: String
    let recoveryPct: Int?
    let sleepPct: Int?
    let strainPct: Int
    let targetStrainMin: Int
    let targetStrainMax: Int
    let energyBankPct: Int?
    let energyBankLabel: String
    let suggestDeload: Bool
    let headline: String
    let summary: String
    let healthMonitor: [HealthMonitorItem]
    let recommendations: [CoachRecommendation]
}

enum HealthCoachEngine {
    static func evaluate(
        profile: UserProfile,
        dailyHealth: [DailyHealthRecord],
        watchWorkouts: [WatchWorkoutRecord],
        sessions: [WorkoutSession],
        activeDiet: DietPlan?,
        activeDay: RoutineDay?,
        inBodyScans: [InBodyScan] = [],
        cardioSessions: [CardioSession] = [],
        now: Date = Date()
    ) -> BevelHealthReport {
        let todayKey = DateKeyFormatter.localDateKey(from: now)
        let sortedHealth = dailyHealth.sorted { $0.dateKey > $1.dateKey }
        let todayEntry = sortedHealth.first { $0.dateKey == todayKey }

        let recentWindow = sortedHealth.filter { daysAgo(dateKey: $0.dateKey, from: now) <= 3 }
        let baselineWindow = sortedHealth.filter { daysAgo(dateKey: $0.dateKey, from: now) <= 14 }

        let freshSleep = recentWindow.first { $0.sleepDurationMinutes != nil }
        let freshRhr = recentWindow.first { $0.restingHeartRate != nil }
        let freshHrv = recentWindow.first { $0.hrvMs != nil }

        let baseRhrVals = baselineWindow.filter { $0.id != freshRhr?.id }.compactMap(\.restingHeartRate).map(Double.init)
        let baseHrvVals = baselineWindow.filter { $0.id != freshHrv?.id }.compactMap(\.hrvMs).map(Double.init)
        let baseSleepVals = baselineWindow.filter { $0.id != freshSleep?.id }.compactMap(\.sleepDurationMinutes).map(Double.init)

        let baselineRhr = avg(baseRhrVals)
        let baselineHrv = avg(baseHrvVals)
        let baselineSleep = avg(baseSleepVals)

        // 1. Sleep Score (Bevel Sleep Ring)
        var sleepPct: Int?
        if let mins = freshSleep?.sleepDurationMinutes {
            var base: Double
            if mins >= 450 {
                base = 92 + min(8.0, (Double(mins - 450) / 45.0) * 8.0)
            } else if mins >= 405 {
                base = 76 + (Double(mins - 405) / 45.0) * 16.0
            } else if mins >= 345 {
                base = 52 + (Double(mins - 345) / 60.0) * 24.0
            } else {
                base = max(20.0, 52.0 - (Double(345 - mins) / 60.0) * 20.0)
            }
            let restorative = (freshSleep?.sleepDeepMinutes ?? 0) + (freshSleep?.sleepRemMinutes ?? 0)
            if restorative > 0 && mins > 0 {
                let ratio = Double(restorative) / Double(mins)
                if ratio >= 0.38 { base += 5 }
                else if ratio < 0.22 { base -= 6 }
            }
            sleepPct = clampInt(base, min: 15, max: 100)
        }

        // 2. Biometric Recovery (HRV + RHR vs 14d baseline)
        let rhrDelta: Double? = {
            guard let r = freshRhr?.restingHeartRate, let b = baselineRhr else { return nil }
            return ((Double(r) - b) * 10).rounded() / 10
        }()
        let hrvDeltaPct: Int? = {
            guard let h = freshHrv?.hrvMs, let b = baselineHrv, b > 0 else { return nil }
            return Int((((Double(h) - b) / b) * 100.0).rounded())
        }()

        var bioScore: Int?
        if freshRhr?.restingHeartRate != nil || freshHrv?.hrvMs != nil {
            var rec = 80.0
            if let rhr = freshRhr?.restingHeartRate {
                if let d = rhrDelta {
                    if d >= 6 { rec -= 28 }
                    else if d >= 4 { rec -= 16 }
                    else if d <= -2 { rec += 8 }
                } else {
                    if rhr <= 56 { rec += 8 }
                    else if rhr >= 72 { rec -= 12 }
                }
            }
            if let hrv = freshHrv?.hrvMs {
                if let pct = hrvDeltaPct {
                    if pct <= -20 { rec -= 28 }
                    else if pct <= -12 { rec -= 15 }
                    else if pct >= 10 { rec += 10 }
                } else {
                    if hrv >= 65 { rec += 8 }
                    else if hrv < 35 { rec -= 15 }
                }
            }
            bioScore = clampInt(rec, min: 20, max: 100)
        }

        // 3. Training Load (RPE 72h + Watch 7d)
        let recentSessions7d = sessions.filter { $0.completedAt != nil && abs(now.timeIntervalSince($0.startedAt)) <= 7 * 86400 }
        let recentSessions72h = recentSessions7d.filter { !$0.isDeload && abs(now.timeIntervalSince($0.startedAt)) <= 3 * 86400 }
        let rpes72h = recentSessions72h.flatMap { s in s.sets.filter { $0.type != .warmup }.compactMap(\.rpe) }
        let avgRecentRpe = avg(rpes72h)

        let recentWatch7d = watchWorkouts.filter { abs(now.timeIntervalSince($0.startedAt)) <= 7 * 86400 }
        var loadScore: Int?
        if !recentSessions7d.isEmpty || !recentWatch7d.isEmpty {
            var score = 88.0
            if let rpe = avgRecentRpe {
                if rpe >= 9.3 { score -= 30 }
                else if rpe >= 8.8 { score -= 16 }
                else if rpe <= 8.2 { score += 6 }
            }
            if recentSessions72h.count >= 3 { score -= 14 }
            if recentWatch7d.contains(where: { abs(now.timeIntervalSince($0.startedAt)) <= 3 * 86400 && $0.durationSeconds > 95 * 60 }) {
                score -= 10
            }
            loadScore = clampInt(score, min: 25, max: 100)
        }

        // 4. Nutrition (Diet PDF + Adherence)
        let adherence = DietPDFParser.computeAdherence(plan: activeDiet, entry: todayEntry, on: now)
        var nutritionScore: Int?
        if let diet = activeDiet {
            let goalBase = diet.goalType == .fatLoss ? 78.0 : (diet.goalType == .muscleGain ? 92.0 : 85.0)
            let hasTodayInput = !(todayEntry?.completedMealIds.isEmpty ?? true) || (todayEntry?.waterLiters ?? 0) > 0 || (todayEntry?.isFreeDay ?? false)
            nutritionScore = hasTodayInput
                ? clampInt(goalBase * 0.45 + Double(adherence.pct) * 0.55, min: 30, max: 100)
                : Int(goalBase)
        }

        // Weighted Readiness
        var weighted: [(Double, Double)] = []
        if let s = sleepPct { weighted.append((Double(s), 0.35)) }
        if let b = bioScore { weighted.append((Double(b), 0.25)) }
        if let l = loadScore { weighted.append((Double(l), 0.25)) }
        if let n = nutritionScore { weighted.append((Double(n), 0.15)) }

        var readinessScore: Int?
        if !weighted.isEmpty {
            let totalW = weighted.reduce(0) { $0 + $1.1 }
            let sum = weighted.reduce(0) { $0 + $1.0 * $1.1 }
            readinessScore = clampInt(sum / totalW, min: 15, max: 100)
        }

        let criticalFatigue = (freshSleep?.sleepDurationMinutes ?? 999) < 330 || (rhrDelta ?? 0) >= 6 || (hrvDeltaPct ?? 0) <= -20
        if criticalFatigue, let r = readinessScore {
            readinessScore = min(r, 54)
        }

        // Bevel Recovery Ring
        var recoveryPct: Int?
        if let b = bioScore, let s = sleepPct {
            recoveryPct = clampInt(Double(b) * 0.6 + Double(s) * 0.4, min: 15, max: 100)
            if criticalFatigue, let r = readinessScore {
                recoveryPct = min(recoveryPct ?? r, r)
            }
        } else {
            recoveryPct = bioScore ?? sleepPct ?? readinessScore
        }

        // Bevel Strain Ring today + Target Strain calibrated to Recovery
        let strainPct = computeTodayStrain(
            todayKey: todayKey,
            sessions: sessions,
            watchWorkouts: watchWorkouts,
            cardioSessions: cardioSessions,
            todayEntry: todayEntry
        )
        let recRef = recoveryPct ?? 72
        let targetStrain: (min: Int, max: Int) =
            recRef >= 85 ? (65, 85) :
            recRef >= 70 ? (50, 72) :
            recRef >= 52 ? (35, 55) : (15, 35)

        // Bevel Energy Bank
        var energyBankPct: Int?
        var energyBankLabel = "Sincroniza Apple Salud para estimar tu energía"
        if recoveryPct != nil || sleepPct != nil {
            let morning = Double(recoveryPct ?? sleepPct ?? 75) * 0.65 + Double(sleepPct ?? recoveryPct ?? 75) * 0.35
            let deficitPenalty = activeDiet?.goalType == .fatLoss ? 4.0 : 0.0
            let waterBonus = adherence.waterLiters >= adherence.waterTarget * 0.7 ? 4.0 : 0.0
            let bank = clampInt(morning - Double(strainPct) * 0.55 - deficitPenalty + waterBonus, min: 5, max: 100)
            energyBankPct = bank
            energyBankLabel =
                bank >= 75 ? "Batería alta · gran reserva para entrenar fuerte" :
                bank >= 48 ? "Reserva estable · hidrátate y cumple tus comidas" :
                bank >= 25 ? "Desgaste notable · prioriza recuperación post-sesión" :
                "Batería baja · prioriza sueño y comida de recuperación"
        }

        // Level & Directives
        let level: ReadinessLevel
        let label: String
        let suggestDeload: Bool
        let headline: String
        let summary: String

        if let score = readinessScore {
            if score >= 85 {
                level = .peak
                label = "Óptimo · Luz verde"
                suggestDeload = false
                headline = "Meta Esfuerzo \(targetStrain.min)–\(targetStrain.max)% · Luz verde para PR o subir carga."
                summary = "Tu descanso, HRV/FC y carga reciente están alineados. Aprovecha hoy para empujar dentro del RPE objetivo."
            } else if score >= 70 {
                level = .ready
                label = "Listo para entrenar"
                suggestDeload = false
                headline = "Meta Esfuerzo \(targetStrain.min)–\(targetStrain.max)% · Rutina normal a RPE objetivo."
                summary = "Sigue tus sugerencias de Triple Progresión / DDP cuidando repeticiones limpias."
            } else if score >= 52 {
                level = .moderate
                label = "Moderado · Controla RPE"
                suggestDeload = false
                headline = "Meta Esfuerzo \(targetStrain.min)–\(targetStrain.max)% · Técnica limpia y RPE −0.5."
                summary = "Consolida cargas en lugar de forzar saltos agresivos hoy."
            } else {
                level = .recover
                label = "Fatiga alta · Recuperación"
                suggestDeload = true
                headline = "Meta Esfuerzo \(targetStrain.min)–\(targetStrain.max)% · Sugiere Deload −10%."
                summary = "Señales de recuperación incompleta. Activar Deload −10% protege tus articulaciones y acelera el rebote."
            }
        } else {
            level = .baseline
            label = "Sin calibrar"
            suggestDeload = false
            headline = "Sincroniza Apple Salud para llenar tus anillos Bevel."
            summary = "Con un toque leemos tu Apple Watch (workouts, sueño, HRV y FC en reposo)."
        }

        // Health Monitor 4 tiles
        let monitor: [HealthMonitorItem] = [
            buildHrvTile(fresh: freshHrv?.hrvMs, base: baselineHrv, deltaPct: hrvDeltaPct),
            buildRhrTile(fresh: freshRhr?.restingHeartRate, base: baselineRhr, delta: rhrDelta),
            buildSleepTile(fresh: freshSleep?.sleepDurationMinutes, base: baselineSleep),
            buildNutritionTile(diet: activeDiet, adherence: adherence),
        ]

        // Cross-signal Recommendations
        var recs: [CoachRecommendation] = []
        if let mins = freshSleep?.sleepDurationMinutes, mins < 360 {
            let highRpe = (avgRecentRpe ?? 0) >= 8.7
            recs.append(
                CoachRecommendation(
                    id: "sleep-short",
                    severity: highRpe ? .action : .warning,
                    title: "Sueño corto (\(DateKeyFormatter.formatMinutes(mins)))",
                    detail: highRpe
                        ? "Dormiste menos de 6 h y tu RPE reciente promedia \(String(format: "%.1f", avgRecentRpe ?? 0)). Activa Deload −10% hoy."
                        : "Dormiste menos de 6 h. Evita subir peso hoy y prioriza técnica limpia.",
                    quickAction: highRpe ? .activateDeload : nil,
                    quickActionLabel: highRpe ? "Activar Deload −10%" : nil
                )
            )
        } else if freshSleep == nil {
            recs.append(
                CoachRecommendation(
                    id: "sync-hk",
                    severity: .info,
                    title: "Sincroniza tu Apple Watch con HealthKit",
                    detail: "Toca Sincronizar para leer automáticamente entrenamientos con FC, sueño Profundo/REM, HRV y FC reposo.",
                    quickAction: .syncHealthKit,
                    quickActionLabel: "Sincronizar Apple Salud"
                )
            )
        }

        if (rhrDelta ?? 0) >= 4 || (hrvDeltaPct ?? 0) <= -15 {
            recs.append(
                CoachRecommendation(
                    id: "autonomic",
                    severity: .action,
                    title: "Estrés fisiológico elevado detectado",
                    detail: "Tu HRV bajó o tu FC en reposo subió respecto a tu línea base de 14 días. Baja el volumen o activa Deload −10%.",
                    quickAction: .activateDeload,
                    quickActionLabel: "Activar Deload −10%"
                )
            )
        }

        if let diet = activeDiet {
            if diet.goalType == .fatLoss {
                recs.append(
                    CoachRecommendation(
                        id: "deficit",
                        severity: (avgRecentRpe ?? 0) >= 8.8 ? .warning : .info,
                        title: "\(diet.goalLabel) (\(diet.targetCalories ?? 0) kcal)",
                        detail: "Mantén proteína alta (~\(diet.proteinGrams ?? 180) g) y coloca tus carbohidratos (camote/arroz) cerca de tu entrenamiento.",
                        quickAction: .openDiet,
                        quickActionLabel: "Ver dieta hoy"
                    )
                )
            }
            if adherence.waterLiters < adherence.waterTarget * 0.5 {
                recs.append(
                    CoachRecommendation(
                        id: "water",
                        severity: .warning,
                        title: String(format: "Hidratación baja (%.1f / %.1f L)", adherence.waterLiters, adherence.waterTarget),
                        detail: "Toma al menos 500 ml de agua antes de entrenar para sostener fuerza y controlar el RPE.",
                        quickAction: .openDiet,
                        quickActionLabel: "Registrar agua"
                    )
                )
            }
            if let entry = todayEntry, !entry.loggedExtraFoods.isEmpty {
                let reb = DietRebalanceEngine.evaluate(plan: diet, entry: entry, latestInBody: inBodyScans.sorted { $0.measuredAt > $1.measuredAt }.first)
                recs.append(
                    CoachRecommendation(
                        id: "extra-food-rebalance",
                        severity: reb.status == .overBudget ? .warning : .info,
                        title: "Ajuste por comida extra (+\(reb.extraKcal) kcal)",
                        detail: reb.softRecoveryTip ?? "\(reb.fatGuidance) \(reb.carbGuidance)",
                        quickAction: .openDiet,
                        quickActionLabel: "Ver ajuste"
                    )
                )
            }
            if let lab = diet.labStudiesNote, !lab.isEmpty {
                recs.append(
                    CoachRecommendation(
                        id: "lab",
                        severity: .info,
                        title: "Recordatorio de estudios clínicos",
                        detail: lab,
                        quickAction: nil,
                        quickActionLabel: nil
                    )
                )
            }
        }

        if let latestWatch = recentWatch7d.sorted(by: { $0.startedAt > $1.startedAt }).first,
           let hr = latestWatch.avgHeartRate {
            let mins = latestWatch.durationSeconds / 60
            let isCardio = ["walking", "running", "cycling", "stair", "elliptical", "cardio"].contains {
                latestWatch.activityType.lowercased().contains($0)
            }
            if isCardio {
                let inZ2 = hr >= 110 && hr <= 142
                recs.append(
                    CoachRecommendation(
                        id: "zone2",
                        severity: inZ2 ? .positive : .info,
                        title: inZ2 ? "Zona 2 excelente (\(hr) bpm)" : "\(latestWatch.spanishActivityLabel): \(hr) bpm (\(mins) min)",
                        detail: inZ2
                            ? "Frecuencia cardiaca ideal para oxidar grasa sin interferir con tu recuperación muscular."
                            : "Para Zona 2 aeróbica busca mantenerte entre 115 y 140 bpm.",
                        quickAction: nil,
                        quickActionLabel: nil
                    )
                )
            }
        }

        // 5. InBody × Dieta × Entrenamiento (evolución grasa/músculo + proteína g/kg + BMR)
        let sortedScans = inBodyScans.sorted { $0.measuredAt > $1.measuredAt }
        if let latestScan = sortedScans.first {
            if sortedScans.count >= 2 {
                let prevScan = sortedScans[1]
                let fatDeltaKg = ((latestScan.bodyFatMassKg - prevScan.bodyFatMassKg) * 10).rounded() / 10
                let fatDeltaPct = ((latestScan.bodyFatPercent - prevScan.bodyFatPercent) * 10).rounded() / 10
                let muscleDeltaKg = ((latestScan.skeletalMuscleMassKg - prevScan.skeletalMuscleMassKg) * 10).rounded() / 10
                let visceralNote: String = {
                    if let currV = latestScan.visceralFatLevel, let prevV = prevScan.visceralFatLevel, currV < prevV {
                        return " Grasa visceral bajó de \(prevV) a \(currV)."
                    }
                    return ""
                }()

                if fatDeltaKg <= -0.5 && muscleDeltaKg <= -0.5 {
                    recs.append(
                        CoachRecommendation(
                            id: "inbody-trend-cut",
                            severity: .positive,
                            title: String(format: "InBody: %.1f kg grasa (%.1f%% PGC)", fatDeltaKg, fatDeltaPct),
                            detail: String(
                                format: "Gran recorte de grasa (%@%% → %@%%), pero tu MME bajó %.1f kg (%.1f → %.1f kg).%@ Prioriza proteína alta y evita llegar a RPE 10 para proteger músculo en el próximo escaneo.",
                                String(format: "%.1f", prevScan.bodyFatPercent),
                                String(format: "%.1f", latestScan.bodyFatPercent),
                                muscleDeltaKg,
                                prevScan.skeletalMuscleMassKg,
                                latestScan.skeletalMuscleMassKg,
                                visceralNote
                            ),
                            quickAction: .openInBody,
                            quickActionLabel: "Ver InBody"
                        )
                    )
                } else if fatDeltaKg <= -0.3 && muscleDeltaKg > -0.5 {
                    recs.append(
                        CoachRecommendation(
                            id: "inbody-trend-recomp",
                            severity: .positive,
                            title: String(format: "Recomposición limpia: %.1f kg grasa · %+.1f kg MME", fatDeltaKg, muscleDeltaKg),
                            detail: String(
                                format: "Bajaste grasa (%.1f%%) preservando masa muscular esquelética (%.1f kg).%@ Sigue exactamente con este ritmo de carga progresiva y dieta.",
                                latestScan.bodyFatPercent,
                                latestScan.skeletalMuscleMassKg,
                                visceralNote
                            ),
                            quickAction: .openInBody,
                            quickActionLabel: "Ver InBody"
                        )
                    )
                } else if muscleDeltaKg >= 0.4 {
                    recs.append(
                        CoachRecommendation(
                            id: "inbody-trend-gain",
                            severity: .positive,
                            title: String(format: "InBody: +%0.1f kg músculo esquelético", muscleDeltaKg),
                            detail: String(
                                format: "Tu MME subió a %.1f kg con %.1f%% de grasa corporal. Buen soporte de volumen y recuperación.",
                                latestScan.skeletalMuscleMassKg,
                                latestScan.bodyFatPercent
                            ),
                            quickAction: .openInBody,
                            quickActionLabel: "Ver InBody"
                        )
                    )
                }
            }

            if let diet = activeDiet, latestScan.weightKg > 0 {
                if let prot = diet.proteinGrams, prot > 0 {
                    let gPerKg = Double(prot) / latestScan.weightKg
                    if gPerKg < 1.6 {
                        recs.append(
                            CoachRecommendation(
                                id: "inbody-protein-low",
                                severity: .warning,
                                title: String(format: "Proteína justa para %.1f kg (%.1f g/kg)", latestScan.weightKg, gPerKg),
                                detail: "Con tu peso actual de InBody conviene apuntar a 1.8–2.2 g/kg (~\(Int((latestScan.weightKg * 2.0).rounded())) g/día) para blindar tu masa muscular.",
                                quickAction: .openDiet,
                                quickActionLabel: "Ajustar dieta"
                            )
                        )
                    } else if let bmr = latestScan.bmrKcal, let kcal = diet.targetCalories {
                        let diff = kcal - bmr
                        let severity: CoachSeverity = diff < 0 ? .warning : .info
                        let title = diff < 0
                            ? "Dieta (\(kcal) kcal) debajo de tu BMR (\(bmr) kcal)"
                            : String(format: "Proteína óptima (%.1f g/kg) · BMR %d kcal", gPerKg, bmr)
                        let detail = diff < 0
                            ? "Comer por debajo de tu Tasa Metabólica Basal acelera pérdida de MME. Consulta ajuste calórico o usa tu día libre estratégicamente."
                            : "Tu plan de \(kcal) kcal está +\(diff) kcal sobre tu BMR de InBody con \(prot) g de proteína para retener tus \(String(format: "%.1f", latestScan.skeletalMuscleMassKg)) kg de músculo."
                        recs.append(
                            CoachRecommendation(
                                id: "inbody-diet-check",
                                severity: severity,
                                title: title,
                                detail: detail,
                                quickAction: .openInBody,
                                quickActionLabel: "Ver InBody"
                            )
                        )
                    }
                }
            }
        }

        if let diet = activeDiet, DietPDFParser.isSunday(now) {
            let pendingVitD = DietPDFParser.sundayOnlySupplements(for: diet).filter { supp in
                !(todayEntry?.completedSupplements.contains(supp) ?? false)
            }
            if let vitD = pendingVitD.first {
                recs.insert(
                    CoachRecommendation(
                        id: "sunday-vitamin-d",
                        severity: .info,
                        title: "☀️ Recordatorio de domingo: \(vitD)",
                        detail: "Toma semanal (1 vez cada domingo). Tómala junto a una comida con grasas saludables para mejor absorción.",
                        quickAction: .openDiet,
                        quickActionLabel: "Marcar toma"
                    ),
                    at: 0
                )
            }
        }

        if level == .peak {
            recs.insert(
                CoachRecommendation(
                    id: "peak",
                    severity: .positive,
                    title: "Recuperación \(recoveryPct ?? 90)% · Día ideal para progresar",
                    detail: activeDay.map { "Listo para \"\($0.name)\" (meta Esfuerzo \(targetStrain.min)–\(targetStrain.max)%)." }
                        ?? "Aprovecha hoy para empujar cargas limpias dentro de tu RPE objetivo.",
                    quickAction: nil,
                    quickActionLabel: nil
                ),
                at: 0
            )
        }

        return BevelHealthReport(
            readinessScore: readinessScore,
            readinessLevel: level,
            readinessLabel: label,
            recoveryPct: recoveryPct,
            sleepPct: sleepPct,
            strainPct: strainPct,
            targetStrainMin: targetStrain.min,
            targetStrainMax: targetStrain.max,
            energyBankPct: energyBankPct,
            energyBankLabel: energyBankLabel,
            suggestDeload: suggestDeload,
            headline: headline,
            summary: summary,
            healthMonitor: monitor,
            recommendations: recs
        )
    }

    // MARK: - Helpers

    private static func computeTodayStrain(
        todayKey: String,
        sessions: [WorkoutSession],
        watchWorkouts: [WatchWorkoutRecord],
        cardioSessions: [CardioSession],
        todayEntry: DailyHealthRecord?
    ) -> Int {
        var pts = 0.0
        for s in sessions where s.completedAt != nil && DateKeyFormatter.localDateKey(from: s.startedAt) == todayKey {
            for set in s.sets where set.type != .warmup {
                let rpe = set.rpe ?? 8.0
                pts += 2.2 * max(0.6, (rpe - 5.0) / 3.5)
            }
        }
        let linkedWatchIds = Set(cardioSessions.compactMap(\.linkedWatchWorkoutId))
        for w in watchWorkouts where DateKeyFormatter.localDateKey(from: w.startedAt) == todayKey {
            let mins = Double(w.durationSeconds) / 60.0
            let hrBonus = (w.avgHeartRate ?? 0) >= 130 ? 1.25 : 1.0
            let kcalFactor = w.activeCalories.map { Double($0) / 14.0 } ?? (mins * 0.45)
            let weight = w.linkedSessionId != nil ? 0.45 : 1.0
            pts += kcalFactor * hrBonus * weight
        }
        for c in cardioSessions where DateKeyFormatter.localDateKey(from: c.startedAt) == todayKey {
            if let wid = c.linkedWatchWorkoutId, linkedWatchIds.contains(wid),
               watchWorkouts.contains(where: { $0.id == wid }) {
                continue // ya contado vía watchWorkouts
            }
            let hrBonus = (c.avgHeartRate ?? 0) >= 135 ? 1.2 : 1.0
            let kcalFactor = c.calories.map { Double($0) / 14.0 } ?? (Double(c.durationMinutes) * 0.5)
            pts += kcalFactor * hrBonus
        }
        if let steps = todayEntry?.steps, steps > 2000 {
            pts += min(18.0, Double(steps - 2000) / 700.0)
        }
        guard pts > 0 else { return 0 }
        return clampInt((1.0 - exp(-pts / 55.0)) * 100.0, min: 0, max: 100)
    }

    private static func buildHrvTile(fresh: Int?, base: Double?, deltaPct: Int?) -> HealthMonitorItem {
        guard let v = fresh else {
            return HealthMonitorItem(id: "hrv", label: "HRV (SDNN)", valueLabel: "—", baselineLabel: "Sin datos", status: .noData, statusLabel: "Sin datos")
        }
        let status: VitalStatus = deltaPct.map { $0 <= -15 ? .low : ($0 >= 8 ? .optimal : .normal) } ?? (v >= 60 ? .optimal : (v < 35 ? .low : .normal))
        let baseStr = base.map { "Base \(Int($0.rounded())) ms (\(deltaPct ?? 0 >= 0 ? "+" : "")\(deltaPct ?? 0)%)" } ?? "1ra medición"
        return HealthMonitorItem(
            id: "hrv",
            label: "HRV (SDNN)",
            valueLabel: "\(v) ms",
            baselineLabel: baseStr,
            status: status,
            statusLabel: status == .optimal ? "Óptimo" : (status == .low ? "Bajo" : "En rango")
        )
    }

    private static func buildRhrTile(fresh: Int?, base: Double?, delta: Double?) -> HealthMonitorItem {
        guard let v = fresh else {
            return HealthMonitorItem(id: "rhr", label: "FC Reposo", valueLabel: "—", baselineLabel: "Sin datos", status: .noData, statusLabel: "Sin datos")
        }
        let status: VitalStatus = delta.map { $0 >= 4 ? .elevated : ($0 <= -2 ? .optimal : .normal) } ?? (v <= 58 ? .optimal : (v >= 72 ? .elevated : .normal))
        let baseStr = base.map { String(format: "Base %d bpm (%@%.1f)", Int($0.rounded()), (delta ?? 0) >= 0 ? "+" : "", delta ?? 0) } ?? "1ra medición"
        return HealthMonitorItem(
            id: "rhr",
            label: "FC Reposo",
            valueLabel: "\(v) bpm",
            baselineLabel: baseStr,
            status: status,
            statusLabel: status == .optimal ? "Óptimo" : (status == .elevated ? "Elevado" : "En rango")
        )
    }

    private static func buildSleepTile(fresh: Int?, base: Double?) -> HealthMonitorItem {
        guard let mins = fresh else {
            return HealthMonitorItem(id: "sleep", label: "Sueño", valueLabel: "—", baselineLabel: "Meta 7h 30m", status: .noData, statusLabel: "Sin datos")
        }
        let status: VitalStatus = mins >= 450 ? .optimal : (mins >= 405 ? .normal : .low)
        let baseStr = base.map { "Media \(DateKeyFormatter.formatMinutes(Int($0.rounded())))" } ?? "Meta 7h 30m"
        return HealthMonitorItem(
            id: "sleep",
            label: "Sueño",
            valueLabel: DateKeyFormatter.formatMinutes(mins),
            baselineLabel: baseStr,
            status: status,
            statusLabel: status == .optimal ? "Óptimo" : (status == .low ? "Corto" : "En rango")
        )
    }

    private static func buildNutritionTile(
        diet: DietPlan?,
        adherence: (mealsDone: Int, mealsTotal: Int, suppsDone: Int, suppsTotal: Int, waterLiters: Double, waterTarget: Double, isFreeDay: Bool, pct: Int)
    ) -> HealthMonitorItem {
        guard let diet else {
            return HealthMonitorItem(id: "nutrition", label: "Nutrición", valueLabel: "—", baselineLabel: "Sube tu dieta PDF", status: .noData, statusLabel: "Sin plan")
        }
        let status: VitalStatus = adherence.pct >= 80 ? .optimal : (adherence.pct >= 50 ? .normal : .low)
        return HealthMonitorItem(
            id: "nutrition",
            label: "Nutrición",
            valueLabel: "\(adherence.pct)%",
            baselineLabel: String(format: "%.1f/%.1fL · %d kcal", adherence.waterLiters, adherence.waterTarget, diet.targetCalories ?? 0),
            status: status,
            statusLabel: status == .optimal ? "En meta" : (status == .normal ? "En curso" : "Pendiente")
        )
    }

    private static func avg(_ vals: [Double]) -> Double? {
        guard !vals.isEmpty else { return nil }
        return vals.reduce(0, +) / Double(vals.count)
    }

    private static func clampInt(_ value: Double, min: Int, max: Int) -> Int {
        Swift.max(min, Swift.min(max, Int(value.rounded())))
    }

    private static func daysAgo(dateKey: String, from now: Date) -> Double {
        let df = DateFormatter()
        df.dateFormat = "yyyy-MM-dd"
        guard let d = df.date(from: dateKey) else { return 999 }
        return abs(now.timeIntervalSince(d)) / 86400.0
    }
}
