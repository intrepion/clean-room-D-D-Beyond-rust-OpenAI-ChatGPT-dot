import Foundation
import WayfarerRust

enum LedgerError: Error { case invalidInput, invalidOutput, rejected(String) }
enum LedgerBridge {
    static let classes = ["barbarian","bard","cleric","druid","fighter","monk","paladin","ranger","rogue","sorcerer","warlock","wizard"]
    static func create(name:String,characterClass:String) throws -> [String:Any] {
        let result=try execute(["action":"create","name":name,"class":characterClass,"ancestry":"Human","background":"Wanderer","scores":[15,14,13,12,10,8]])
        guard let sheet=result["sheet"] as? [String:Any] else { throw LedgerError.invalidOutput }
        return sheet
    }
    static func adjustHP(character:[String:Any],delta:Int) throws -> [String:Any] {
        guard delta == 1 || delta == -1 else { throw LedgerError.invalidInput }
        let result=try execute(["action":"hp","character":character,"delta":delta])
        guard let sheet=result["sheet"] as? [String:Any] else { throw LedgerError.invalidOutput }
        return sheet
    }
    static func check(modifier:Int) throws -> Int {
        let result=try execute(["action":"roll","sides":20,"count":1,"bonus":modifier,"mode":"normal","entropy":[UInt32.random(in:0..<4294967280)]])
        guard let roll=result["roll"] as? [String:Any],let total=roll["total"] as? Int else {throw LedgerError.invalidOutput}
        return total
    }
    static func execute(_ command: [String: Any]) throws -> [String: Any] {
        let data = try JSONSerialization.data(withJSONObject: command, options: [.sortedKeys])
        guard let pointer = wlm_input(data.count) else { throw LedgerError.invalidInput }
        data.copyBytes(to: pointer, count: data.count)
        guard let output = wlm_execute() else { throw LedgerError.invalidOutput }
        let copied = Data(bytes: output, count: wlm_output_len())
        guard let result = try JSONSerialization.jsonObject(with: copied) as? [String: Any] else { throw LedgerError.invalidOutput }
        if result["kind"] as? String == "error" { throw LedgerError.rejected(result["error"] as? String ?? "Invalid command") }
        return result
    }
    static func roll() throws -> Int { try check(modifier:0) }
}
