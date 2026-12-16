import SwiftUI

struct PRScoreboardView: View {
    @Bindable var store: AppStore

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 12) {
                    let prs = store.profilePRs
                    if prs.isEmpty {
                        VStack(spacing: 6) {
                            Text("Sin récords todavía")
                                .font(.headline)
                            Text("Completa tu primera sesión en \(store.activeProfile.name) para calcular tus PRs y 1RM estimado.")
                                .font(.caption)
                                .foregroundStyle(AppTheme.inkSecondary)
                                .multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity)
                        .darkCard()
                    } else {
                        VStack(spacing: 8) {
                            ForEach(prs) { pr in
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(store.exercise(byId: pr.exerciseId)?.name ?? pr.exerciseId)
                                            .font(.subheadline.weight(.semibold))
                                            .foregroundStyle(AppTheme.inkPrimary)
                                        Text("\(pr.reps)RM · 1RM est. \(String(format: "%.1f", pr.estimated1RM)) \(pr.unit.label) · \(DateKeyFormatter.shortDate(pr.date))")
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.inkSecondary)
                                    }
                                    Spacer()
                                    Text("\(String(format: "%.1f", pr.weight)) \(pr.unit.label)")
                                        .font(.subheadline.weight(.bold))
                                        .monospacedDigit()
                                        .foregroundStyle(AppTheme.accentGreen)
                                }
                                .padding(11)
                                .background(AppTheme.bgChip)
                                .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                            }
                        }
                        .darkCard()
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
            }
            .background(AppTheme.bgScreen)
            .navigationTitle("PR Scoreboard")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    ProfileSwitcherMenu(store: store)
                }
            }
        }
    }
}
