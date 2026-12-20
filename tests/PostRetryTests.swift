import Foundation

@main
struct PostRetryTests {
    static func main() {
        let probe = SharingProbe()
        precondition(SharingProbe(name: probe.name) != nil)
        precondition(SharingProbe(name: "together-" + String(repeating: "a", count: 64)) == nil)
        precondition(SharingProbe(name: SharingProbe.prefix + "malformed") == nil)
        let samples = probe.fixtures(.original)
        precondition(samples.count == 5 && probe.matches(.original, in: samples))
        precondition(!SharingProbe().matches(.original, in: samples))
        precondition(!probe.matches(.partner, in: probe.fixtures(.sameAccount)))
        for (id, text) in samples {
            var partial = samples
            partial.removeValue(forKey: id)
            precondition(!probe.matches(.original, in: partial))
            precondition(id.utf8.count == 64 && text.utf8.count <= 16_384)
            let parsed = try! JSONSerialization.jsonObject(with: Data(text.utf8)) as! [String: Any]
            precondition(parsed["author"] as? Int == 0)
        }
        let fresh = #"{"kind":"space","space":"connect","day":"2026-02-12","text":"Hey, \"you\", 💛\\","author":1,"at":123}"#
        let legacy = #"{"kind":"space","space":"connect","author":1,"day":"2026-02-12","at":123,"text":"Hey, \"you\", 💛\\"}"#
        precondition(matchesPostRetry(fresh, fresh))
        precondition(matchesPostRetry(legacy, fresh))
        precondition(matchesPostRetry(fresh, legacy))

        let like = #"{"kind":"like","liked":true}"#
        precondition(matchesPostRetry(like, like))
        precondition(!matchesPostRetry(like, #"{"liked":true,"kind":"like"}"#))
        precondition(!matchesPostRetry(fresh, String(legacy.dropLast())))

        for (before, after) in [
            ("Hey", "Hi"), ("connect", "workout"), ("2026-02-12", "2026-02-13"),
            ("123", "124"), (#""author":1"#, #""author":0"#), (#""author":1"#, #""author":true"#)
        ] {
            precondition(!matchesPostRetry(fresh, legacy.replacingOccurrences(of: before, with: after)))
        }

        // Reordering must not normalize invalid posts or extra fields.
        for (before, after) in [
            (#""kind":"space""#, #""kind":"comment""#),
            (#""author":1,"#, ""), (#""author":1"#, #""author":true"#),
            (#""at":123"#, #""at":123,"extra":true"#), (#""at":123"#, #""at":null"#)
        ] {
            let a = fresh.replacingOccurrences(of: before, with: after)
            let b = legacy.replacingOccurrences(of: before, with: after)
            precondition(!matchesPostRetry(a, b))
        }
    }
}
