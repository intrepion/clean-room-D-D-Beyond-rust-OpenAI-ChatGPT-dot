import Foundation
@main struct Smoke {
 static func main() throws {
    let r=try LedgerBridge.execute(["action":"create","name":"Mira 🧭","class":"fighter","ancestry":"Human","background":"Wanderer","scores":[15,14,13,12,10,8]])
    let sheet=r["sheet"] as! [String:Any]
    let character=sheet["character"] as! [String:Any]
    precondition(character["name"] as! String == "Mira 🧭")
    precondition(character["hp"] as! Int == 11)
    let roll=try LedgerBridge.execute(["action":"roll","sides":20,"count":1,"bonus":2,"mode":"normal","entropy":[19]])
    precondition((roll["roll"] as! [String:Any])["total"] as! Int == 22)
    print("Swift ↔ Rust bridge verified")
 }
}
