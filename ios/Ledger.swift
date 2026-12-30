import Foundation
import WayfarerRust

enum LedgerError: Error { case invalidInput, invalidOutput, rejected(String) }
enum LedgerBridge {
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
    static func roll() throws -> Int {
        let result = try execute(["action":"roll","sides":20,"count":1,"bonus":0,"mode":"normal","entropy":[UInt32.random(in: 0..<4294967280)]])
        guard let roll = result["roll"] as? [String: Any], let total = roll["total"] as? Int else { throw LedgerError.invalidOutput }
        return total
    }
}
