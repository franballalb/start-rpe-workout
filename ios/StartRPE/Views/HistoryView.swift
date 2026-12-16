import SwiftUI

struct HistoryView: View {
    @Bindable var store: AppStore

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 12) {
                    if store.profileSessions.isEmpty {
                        VStack(spacing: 6) {
                            Text("Sin sesiones guardadas")
                                .font(.headline)
                            Text("Cuando guardes un entrenamiento en \(store.activeProfile.name), aparecerá aquí junto a su telemetría del Apple Watch.")
                                .font(.caption)
                                .foregroundStyle(AppTheme.inkSecondary)
                                .multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity)
                        .darkCard()
                    } else {
                        VStack(spacing: 10) {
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
                                .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                                .overlay(RoundedRectangle(cornerRadius: 16).stroke(AppTheme.rule, lineWidth: 1))
                            }
                        }
                        .darkCard()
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
}
