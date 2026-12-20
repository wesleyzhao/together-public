import Foundation

// Older clients reordered the six members of a space post after reloading
// its outbox. CloudKit may already have committed the first attempt.
func matchesPostRetry(_ saved: String, _ pending: String) -> Bool {
    if saved == pending { return true }
    guard let first = sortedPost(saved), let second = sortedPost(pending) else { return false }
    return first == second
}

private struct SpacePost: Decodable {
    let kind, space, day, text: String
    let author, at: Int
}

private func sortedPost(_ wire: String) -> Data? {
    let data = Data(wire.utf8)
    // Decodable checks the types (including integers versus booleans), while
    // the dictionary count rejects fields not present in the legacy schema.
    guard let post = try? JSONDecoder().decode(SpacePost.self, from: data),
          post.kind == "space", !post.space.isEmpty, !post.day.isEmpty, !post.text.isEmpty,
          (0...1).contains(post.author), post.at > 0,
          let object = try? JSONSerialization.jsonObject(with: data),
          let fields = object as? [String: Any], fields.count == 6 else { return nil }
    return try? JSONSerialization.data(withJSONObject: fields, options: [.sortedKeys])
}
