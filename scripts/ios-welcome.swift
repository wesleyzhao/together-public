import Foundation
import Vision

let screenshot = URL(fileURLWithPath: CommandLine.arguments[1])
let text = VNRecognizeTextRequest()
text.recognitionLevel = .accurate
text.recognitionLanguages = ["en-US"]
try VNImageRequestHandler(url: screenshot, options: [:]).perform([text])
let lines = (text.results ?? []).compactMap { $0.topCandidates(1).first?.string.lowercased() }
let screen = lines.joined(separator: " ")
exit(screen.contains("connect album") && screen.contains("sample feed") ? 0 : 1)
