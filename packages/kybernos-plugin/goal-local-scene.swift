// Local helper. The only input is a pair of small JPEGs on stdin. Never print diagnostics.
import Foundation
import ImageIO
import Vision

struct Candidate: Encodable {
    let value: String
    let score: Float
}
struct Scene: Encodable {
    let labels: [Candidate]
    let lines: [Candidate]
}

func inspect(_ encoded: String) throws -> Scene {
    guard let data = Data(base64Encoded: encoded),
          let source = CGImageSourceCreateWithData(data as CFData, nil),
          CGImageSourceGetType(source) as String? == "public.jpeg",
          let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let width = properties[kCGImagePropertyPixelWidth] as? Int, (1...512).contains(width),
          let height = properties[kCGImagePropertyPixelHeight] as? Int, (1...512).contains(height)
    else { exit(2) }
    let classifier = VNClassifyImageRequest()
    let ocr = VNRecognizeTextRequest()
    ocr.recognitionLanguages = ["en-US", "fr-FR"]
    ocr.recognitionLevel = .accurate
    ocr.usesLanguageCorrection = false
    ocr.minimumTextHeight = 0.045
    // Avoid starting both Vision models together on a cold preview. Fast OCR
    // scores clear text below the confidence floor on some macOS versions.
    try VNImageRequestHandler(data: data, options: [:]).perform([classifier])
    try VNImageRequestHandler(data: data, options: [:]).perform([ocr])
    let labels = (classifier.results ?? []).filter { $0.confidence >= 0.3 }
        .sorted { $0.confidence > $1.confidence }.prefix(24)
        .map { Candidate(value: $0.identifier, score: $0.confidence) }
    let lines = (ocr.results ?? []).prefix(12).compactMap { $0.topCandidates(1).first }
        .filter { $0.confidence >= 0.8 && (2...40).contains($0.string.utf8.count) }
        .prefix(2).map { Candidate(value: $0.string, score: $0.confidence) }
    return Scene(labels: labels, lines: lines)
}

do {
    let frames = try JSONDecoder().decode([String].self, from: FileHandle.standardInput.readDataToEndOfFile())
    guard frames.count == 2 else { exit(2) }
    let result = try frames.map(inspect)
    FileHandle.standardOutput.write(try JSONEncoder().encode(result))
} catch { exit(1) }
