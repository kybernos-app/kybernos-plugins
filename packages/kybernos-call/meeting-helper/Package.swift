// swift-tools-version:5.9
import PackageDescription

// Kybernos Listen: the meeting listener of kybernos-call. One small executable, no dependency; `build.sh` wraps it into an .app
// (macOS asks for the microphone and the computer's sound per app, and only an app has the sentences that explain why).
let package = Package(
    name: "KybernosListen",
    platforms: [.macOS("14.4")],
    targets: [
        .executableTarget(name: "KybernosListen", path: "Sources/KybernosListen")
    ]
)
