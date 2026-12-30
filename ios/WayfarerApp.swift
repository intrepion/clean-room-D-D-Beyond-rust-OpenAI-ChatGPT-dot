#if canImport(SwiftUI)
import SwiftUI
@main struct WayfarerApp: App {
    @State private var name = "Mira Thorn"
    @State private var characterClass = "fighter"
    @State private var sheet: [String: Any] = [:]
    @State private var roll = "Ready"
    @State private var status = ""
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                Form {
                    Section("Character") {
                        TextField("Name", text: $name)
                        Picker("Class", selection: $characterClass) {
                            ForEach(LedgerBridge.classes,id:\.self) { value in Text(value.capitalized).tag(value) }
                        }
                        Button("Create character") { update() }
                        if let character = sheet["character"] as? [String: Any], let derived = sheet["derived"] as? [String: Any] {
                            Text(character["name"] as? String ?? "")
                            Text("HP \(character["hp"] as? Int ?? 0) / \(derived["max_hp"] as? Int ?? 0)")
                            Text("Armor class \(derived["ac"] as? Int ?? 0)")
                            Text("Initiative \(derived["initiative"] as? Int ?? 0)")
                            HStack {
                                Button("−1 HP") { adjust(character, -1) }.buttonStyle(.bordered).disabled((character["hp"] as? Int ?? 0)==0)
                                Button("+1 HP") { adjust(character, 1) }.buttonStyle(.bordered).disabled((character["hp"] as? Int ?? 0)>=(derived["max_hp"] as? Int ?? 0))
                            }
                            Button("Roll initiative") {
                                do { roll="Initiative: \(try LedgerBridge.check(modifier:derived["initiative"] as? Int ?? 0))" }
                                catch { status=String(describing:error) }
                            }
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
                    if let data = UserDefaults.standard.data(forKey:"character") {
                        do {
                            guard let character=try JSONSerialization.jsonObject(with:data) as? [String:Any] else {throw LedgerError.invalidInput}
                            let result=try LedgerBridge.execute(["action":"inspect","character":character])
                            guard let restored=result["sheet"] as? [String:Any] else {throw LedgerError.invalidOutput}
                            sheet=restored
                            name=character["name"] as? String ?? name
                            characterClass=character["class"] as? String ?? characterClass
                            status="Saved character restored"
                        } catch {status="Saved character could not be read"}
                    }
                }
            }
        }
    }
    private func persist(_ next:[String:Any]) throws {
        guard let character=next["character"] else {throw LedgerError.invalidOutput}
        let bytes=try JSONSerialization.data(withJSONObject:character)
        UserDefaults.standard.set(bytes,forKey:"character")
        sheet=next
        status="Saved on this device"
    }
    private func update() {
        do {try persist(LedgerBridge.create(name:name,characterClass:characterClass))}
        catch {status=String(describing:error)}
    }
    private func adjust(_ character:[String:Any],_ delta:Int){
        do {try persist(LedgerBridge.adjustHP(character:character,delta:delta))}
        catch {status=String(describing:error)}
    }
}
#endif
