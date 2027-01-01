import SwiftUI

struct ContentView: View {
    @Bindable var store: AppStore

    var body: some View {
        ZStack(alignment: .top) {
            TabView(selection: $store.selectedTab) {
                TrainView(store: store)
                    .tabItem {
                        Label("Entrenar", systemImage: "dumbbell.fill")
                    }
                    .tag(AppStore.AppTab.train)

                RoutinesView(store: store)
                    .tabItem {
                        Label("Rutinas", systemImage: "list.bullet.rectangle.portrait")
                    }
                    .tag(AppStore.AppTab.routines)

                HealthHubView(store: store)
                    .tabItem {
                        Label("Health", systemImage: "heart.text.square.fill")
                    }
                    .tag(AppStore.AppTab.health)

                PRScoreboardView(store: store)
                    .tabItem {
                        Label("PRs", systemImage: "trophy.fill")
                    }
                    .tag(AppStore.AppTab.prs)

                HistoryView(store: store)
                    .tabItem {
                        Label("Historial", systemImage: "clock.arrow.circlepath")
                    }
                    .tag(AppStore.AppTab.history)
            }
            .tint(AppTheme.accentGreen)

            if let toast = store.toastMessage {
                Text(toast)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.inkOnAccent)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .background(AppTheme.accentGreen)
                    .clipShape(Capsule())
                    .shadow(radius: 12)
                    .padding(.top, 8)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .animation(.easeOut(duration: 0.2), value: store.toastMessage)
    }
}

struct ProfileSwitcherMenu: View {
    @Bindable var store: AppStore

    var body: some View {
        Menu {
            ForEach(store.db.profiles) { profile in
                Button {
                    store.switchProfile(to: profile.id)
                } label: {
                    if profile.id == store.activeProfile.id {
                        Label("\(profile.name) (\(profile.weightUnit.label))", systemImage: "checkmark")
                    } else {
                        Text("\(profile.name) (\(profile.weightUnit.label))")
                    }
                }
            }
        } label: {
            HStack(spacing: 6) {
                Circle()
                    .fill(store.activeProfile.id == SeedData.profile1Id ? AppTheme.accentGreen : AppTheme.accentViolet)
                    .frame(width: 7, height: 7)
                Text(store.activeProfile.name)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.inkPrimary)
                Text(store.activeProfile.weightUnit.label.uppercased())
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(AppTheme.accentGreen)
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(AppTheme.bgSurface)
                    .clipShape(Capsule())
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(AppTheme.bgChip)
            .clipShape(Capsule())
            .overlay(Capsule().stroke(AppTheme.rule, lineWidth: 1))
        }
    }
}
