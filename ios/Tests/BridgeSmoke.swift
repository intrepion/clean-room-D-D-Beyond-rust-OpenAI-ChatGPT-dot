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
    for characterClass in LedgerBridge.classes {
        let fresh=try LedgerBridge.create(name:"Mira",characterClass:characterClass)
        let c=fresh["character"] as! [String:Any]
        precondition(c["class"] as! String == characterClass)
        let hp=c["hp"] as! Int
        let damaged=try LedgerBridge.adjustHP(character:c,delta:-1)
        let updated=damaged["character"] as! [String:Any]
        precondition(updated["hp"] as! Int == hp-1)
        let bytes=try JSONSerialization.data(withJSONObject:updated)
        let restored=try JSONSerialization.jsonObject(with:bytes) as! [String:Any]
        let inspected=try LedgerBridge.execute(["action":"inspect","character":restored])
        precondition(((inspected["sheet"] as! [String:Any])["character"] as! [String:Any])["hp"] as! Int == hp-1)
        let healed=try LedgerBridge.adjustHP(character:restored,delta:1)
        precondition((healed["character"] as! [String:Any])["hp"] as! Int == hp)
    }
    do { _=try LedgerBridge.adjustHP(character:character,delta:2); preconditionFailure("Invalid HP delta accepted") }
    catch LedgerError.invalidInput {}
    let initiative=try LedgerBridge.check(modifier:-2)
    precondition((-1...18).contains(initiative))
    print("Swift ↔ Rust bridge: all classes, HP, save/inspect and dice verified")
 }
}
