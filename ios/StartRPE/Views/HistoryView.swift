import SwiftUI

struct HistoryView: View {
    @Bindable var store: AppStore

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    WeeklyVolumeCard(store: store)

                    if store.profileSessions.isEmpty && store.profileCardioSessions.isEmpty {
                        VStack(spacing: 6) {
                            Text("Sin sesiones guardadas")
                                .font(.headline)
                                .foregroundStyle(AppTheme.inkPrimary)
                            Text("Cuando guardes un entrenamiento de fuerza o cardio en \(store.activeProfile.name), aparecerá aquí junto a su telemetría del Apple Watch.")
                                .font(.caption)
                                .foregroundStyle(AppTheme.inkSecondary)
                                .multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity)
                        .darkCard(radius: 25)
                    }

                    if !store.profileCardioSessions.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Cardio registrado (\(store.profileCardioSessions.count))")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(AppTheme.inkPrimary)

                            ForEach(store.profileCardioSessions) { cardio in
                                VStack(alignment: .leading, spacing: 6) {
                                    HStack(alignment: .top) {
                                        HStack(spacing: 8) {
                                            Image(systemName: cardio.activity.systemImage)
                                                .foregroundStyle(AppTheme.accentGreen)
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(cardio.title)
                                                    .font(.subheadline.weight(.semibold))
                                                    .foregroundStyle(AppTheme.inkPrimary)
                                                Text("\(DateKeyFormatter.shortDate(cardio.startedAt)) · \(cardio.durationMinutes) min\(cardio.rpe.map { String(format: " · RPE %.1f", $0) } ?? "")")
                                                    .font(.caption2)
                                                    .foregroundStyle(AppTheme.inkSecondary)
                                            }
                                        }
                                        Spacer()
                                        if cardio.isZone2 {
                                            Text("Zona 2")
                                                .font(.system(size: 9, weight: .bold))
                                                .foregroundStyle(AppTheme.accentGreen)
                                                .padding(.horizontal, 7)
                                                .padding(.vertical, 3)
                                                .background(AppTheme.bgHist)
                                                .clipShape(Capsule())
                                        }
                                        Button(role: .destructive) {
                                            store.deleteCardioSession(cardio.id)
                                        } label: {
                                            Image(systemName: "trash")
                                                .font(.caption)
                                                .foregroundStyle(AppTheme.inkSecondary)
                                        }
                                    }

                                    HStack(spacing: 8) {
                                        if let kcal = cardio.calories {
                                            chip("\(kcal) kcal")
                                        }
                                        if let avg = cardio.avgHeartRate {
                                            chip("♥ \(avg)\(cardio.maxHeartRate.map { "/\($0)" } ?? "") bpm", accent: true)
                                        }
                                        if let km = cardio.distanceKm {
                                            chip(String(format: "%.2f km", km))
                                        }
                                    }

                                    if let notes = cardio.notes, !notes.isEmpty {
                                        Text(notes)
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.inkSecondary)
                                    }
                                }
                                .padding(12)
                                .background(AppTheme.bgChip)
                                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 18).stroke(AppTheme.rule, lineWidth: 1))
                            }
                        }
                        .darkCard(radius: 25)
                    }

                    if !store.profileSessions.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Sesiones de Fuerza (\(store.profileSessions.count))")
                                .font(.subheadline.weight(.bold))
                                .foregroundStyle(AppTheme.inkPrimary)

                            ForEach(store.profileSessions) { session in
                                let linkedWatch = store.linkedWatchWorkout(forSessionId: session.id)
                                VStack(alignment: .leading, spacing: 6) {
                                    HStack(alignment: .top) {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text("\(session.routineDayName) · \(DateKeyFormatter.shortDate(session.startedAt))\(session.isDeload ? " · Descarga −10%" : "")")
                                                .font(.subheadline.weight(.semibold))
                                                .foregroundStyle(AppTheme.inkPrimary)
                                            Text("\(session.sets.count) series · \(session.unit.label)\(session.elapsedSeconds.map { " · \($0 / 60)m" } ?? "")")
                                                .font(.caption2)
                                                .foregroundStyle(AppTheme.inkSecondary)
                                        }
                                        Spacer()
                                        Button(role: .destructive) {
                                            store.deleteSession(session.id)
                                        } label: {
                                            Image(systemName: "trash")
                                                .font(.caption)
                                                .foregroundStyle(AppTheme.inkSecondary)
                                        }
                                    }

                                    if let watch = linkedWatch {
                                        HStack(spacing: 8) {
                                            Image(systemName: "applewatch")
                                            Text(watch.spanishActivityLabel)
                                            Text("\(max(1, watch.durationSeconds / 60))m")
                                            if let kcal = watch.activeCalories {
                                                Text("\(kcal) kcal")
                                            }
                                            if let avg = watch.avgHeartRate {
                                                Text("♥ \(avg)\(watch.maxHeartRate.map { "/\($0)" } ?? "") bpm")
                                            }
                                        }
                                        .font(.caption2.weight(.semibold))
                                        .foregroundStyle(AppTheme.accentGreen)
                                        .padding(.horizontal, 9)
                                        .padding(.vertical, 5)
                                        .background(AppTheme.bgHist)
                                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                                        .overlay(RoundedRectangle(cornerRadius: 10).stroke(AppTheme.bgForest, lineWidth: 1))
                                    }
                                }
                                .padding(12)
                                .background(AppTheme.bgChip)
                                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 18).stroke(AppTheme.rule, lineWidth: 1))
                            }
                        }
                        .darkCard(radius: 25)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .background(AppTheme.bgScreen)
            .navigationTitle("Historial")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    ProfileSwitcherMenu(store: store)
                }
            }
        }
    }

    private func chip(_ text: String, accent: Bool = false) -> some View {
        Text(text)
            .font(.caption2.weight(.semibold))
            .monospacedDigit()
            .foregroundStyle(accent ? AppTheme.accentGreen : AppTheme.inkRow)
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(accent ? AppTheme.bgHist : AppTheme.bgSurface)
            .clipShape(Capsule())
    }
}
