#if canImport(SwiftUI)
import SwiftUI
@main struct WayfarerApp: App {
    @State private var name = "Mira Thorn"
    @State private var sheet: [String: Any] = [:]
    @State private var roll = "Ready"
    @State private var status = ""
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                Form {
                    Section("Character") {
                        TextField("Name", text: $name)
                        Button("Create fighter") { update() }
                        if let character = sheet["character"] as? [String: Any], let derived = sheet["derived"] as? [String: Any] {
                            Text(character["name"] as? String ?? "")
                            Text("HP \(character["hp"] as? Int ?? 0) / \(derived["max_hp"] as? Int ?? 0)")
                            Text("Armor class \(derived["ac"] as? Int ?? 0)")
                        }
                    }
                    Section("Dice") {
                        Button("Roll d20") { do { roll = String(try LedgerBridge.roll()) } catch { status = String(describing: error) } }
                        Text(roll)
                    }
                    Text(status)
                    Section("Attribution") { Link("SRD 5.2.1 · CC BY 4.0",destination: URL(string:"https://www.dndbeyond.com/srd")!) }
                }.navigationTitle("Wayfarer Ledger")
                .onAppear {
                    if let data = UserDefaults.standard.data(forKey:"character"), let character = try? JSONSerialization.jsonObject(with:data) as? [String:Any], let result = try? LedgerBridge.execute(["action":"inspect","character":character]) {
                        sheet = result["sheet"] as? [String:Any] ?? [:]
                        name = character["name"] as? String ?? name
                    }
                }
            }
        }
    }
    private func update() {
        do {
            let result = try LedgerBridge.execute(["action":"create","name":name,"class":"fighter","ancestry":"Human","background":"Wanderer","scores":[15,14,13,12,10,8]])
            sheet = result["sheet"] as? [String:Any] ?? [:]
            if let character = sheet["character"] { UserDefaults.standard.set(try JSONSerialization.data(withJSONObject:character),forKey:"character") }
            status = "Saved on this device"
        } catch { status = String(describing:error) }
    }
}
#endif
