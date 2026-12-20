import Foundation
import CryptoKit

// Diagnostics never accept album identifiers, posts or media from the web view.
// Every run gets a fresh UUID. A test zone can never match an album zone.
struct SharingProbe {
    enum Side: String { case original, sameAccount, partner }
    static let prefix = "sharing-check-"
    static let title = "Together · Sample iCloud check"
    let name: String

    init() { name = Self.prefix + UUID().uuidString }
    init?(name: String) {
        guard name.hasPrefix(Self.prefix),
              let id = UUID(uuidString: String(name.dropFirst(Self.prefix.count))),
              name == Self.prefix + id.uuidString else { return nil }
        self.name = name
    }

    private func key(_ suffix: String) -> String {
        let bytes = Data((name + ":" + suffix).utf8)
        return SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    }

    // A tiny synthetic JPEG exercises the same String field as a Daily photo.
    private static let sample = "data:image/jpeg;base64,/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAQAAwDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCOACp7/9k="

    func fixtures(_ side: Side) -> [String: String] {
        let author = side == .original ? 0 : 1
        let post = key("sample")
        let action = #""postId":"\#(post)","author":\#(author),"at":1704110400000"#
        let shared = #""day":"2024-01-01","author":\#(author),"at":1704110400000"#
        let rows = [
            #"{"kind":"like","liked":true,\#(action)}"#,
            #"{"kind":"comment","text":"Sample comment",\#(action)}"#,
            #"{"kind":"space","space":"daily","text":"\#(Self.sample)",\#(shared)}"#,
            #"{"kind":"space","space":"connect","text":"Sample answer",\#(shared)}"#,
            #"{"kind":"space","space":"workout","text":"Week 1 · Day 1 · 1 of 35 sets complete",\#(shared)}"#
        ]
        return Dictionary(uniqueKeysWithValues: rows.enumerated().map {
            (key(side.rawValue + String($0.offset)), $0.element)
        })
    }

    func matches(_ side: Side, in events: [String: String]) -> Bool {
        fixtures(side).allSatisfy { events[$0.key] == $0.value }
    }
}
