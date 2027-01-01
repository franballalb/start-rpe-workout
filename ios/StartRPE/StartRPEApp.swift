import SwiftUI

@main
struct StartRPEApp: App {
    @State private var store = AppStore()
    @State private var theme = ThemeManager.shared

    var body: some Scene {
        WindowGroup {
            ContentView(store: store)
                .preferredColorScheme(theme.appearanceMode.colorScheme)
                .id(theme.revision)
        }
    }
}
