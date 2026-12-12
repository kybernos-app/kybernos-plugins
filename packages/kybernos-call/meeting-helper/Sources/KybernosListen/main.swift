// Kybernos Listen: hears a meeting on this Mac and leaves short WAV pieces in a folder, for the kybernos-call host to transcribe.
//
//   KybernosListen --out <dir> [--mic 0|1] [--system 0|1] [--app <bundle id>] [--frame 0|1] [--lang fr|en] [--label <name>]
//
// --app: hear only that application's sound (its bundle id, and its helpers': « com.google.Chrome » also takes « com.google.Chrome.helper »),
//   instead of everything the computer plays. --frame: while listening, draw a red frame around what is heard (that application's front
//   window, or the whole screen) and a small bar at the top of the screen with a Stop button, like a screen share. --label: the name the
//   bar shows (« Zoom »); --lang: the bar's language.
//
// Two sources, kept apart so the transcript can say who spoke:
//   - "mic": the microphone (the owner), through AVAudioEngine;
//   - "sys": what the computer plays (the other people of a Meet, Zoom or Teams call), through a Core Audio process tap
//     (macOS 14.4+, the « System audio recording » permission).
// Each source is cut on pauses into pieces of 6 to 25 s of 16 kHz mono 16-bit PCM: <dir>/chunks/<src>-<seq>-<startMs>.wav, written
// as .part then renamed, so the host never reads half a file. A piece with no speech is never written.
//
// It talks to the host through files only: <dir>/status.json (state, permissions, levels), written every second; it stops when
// <dir>/stop appears, on SIGTERM/SIGINT, or when <dir>/alive has not been touched for 30 s (the host is gone). Nothing goes on the network.
import AVFoundation
import AudioToolbox
import CoreAudio
import Foundation
import AppKit

setvbuf(stdout, nil, _IOLBF, 0)

func log(_ s: String) { FileHandle.standardError.write(("[listen] " + s + "\n").data(using: .utf8)!) }

// ── options ──
var outPath: String? = nil
var wantMic = true
var wantSystem = true
var appFilter: String? = nil
var wantFrame = false
var uiFr = false
var label = ""
do {
    var args = Array(CommandLine.arguments.dropFirst())
    while !args.isEmpty {
        let a = args.removeFirst()
        switch a {
        case "--out": outPath = args.isEmpty ? nil : args.removeFirst()
        case "--mic": wantMic = (args.isEmpty ? "1" : args.removeFirst()) != "0"
        case "--system": wantSystem = (args.isEmpty ? "1" : args.removeFirst()) != "0"
        case "--app": appFilter = args.isEmpty ? nil : args.removeFirst()
        case "--frame": wantFrame = (args.isEmpty ? "1" : args.removeFirst()) != "0"
        case "--lang": uiFr = (args.isEmpty ? "en" : args.removeFirst()) == "fr"
        case "--label": label = args.isEmpty ? "" : String(args.removeFirst().prefix(60))
        default: break
        }
    }
}
guard let outPath = outPath, outPath.hasPrefix("/") else { log("usage: KybernosListen --out <absolute dir> [--mic 0|1] [--system 0|1]"); exit(2) }
let outDir = URL(fileURLWithPath: outPath, isDirectory: true)
let chunksDir = outDir.appendingPathComponent("chunks", isDirectory: true)
try? FileManager.default.createDirectory(at: chunksDir, withIntermediateDirectories: true)

// ── status.json ──
final class Status {
    let lock = NSLock()
    var state = "starting"
    var mic = wantMic ? "starting" : "off"
    var system = wantSystem ? "starting" : "off"
    var error: String? = nil
    var micLevel: Float = 0
    var sysLevel: Float = 0
    var micHeard = false
    var sysHeard = false
    var chunks = 0
    var stoppedBy: String? = nil
    var appFound = false
    let started = Date()
    func set(_ f: (Status) -> Void) { lock.lock(); f(self); lock.unlock() }
    func write() {
        lock.lock()
        var d: [String: Any] = [
            "v": 1, "pid": Int(getpid()), "state": state, "mic": mic, "system": system,
            "micLevel": Double(micLevel), "sysLevel": Double(sysLevel), "micHeard": micHeard, "sysHeard": sysHeard,
            "chunks": chunks, "startedAt": Int(started.timeIntervalSince1970 * 1000), "at": Int(Date().timeIntervalSince1970 * 1000)
        ]
        if let e = error { d["error"] = e }
        if let b = stoppedBy { d["stoppedBy"] = b }
        if let a = appFilter { d["app"] = a; d["appFound"] = appFound }
        lock.unlock()
        guard let data = try? JSONSerialization.data(withJSONObject: d, options: []) else { return }
        let tmp = outDir.appendingPathComponent("status.json.tmp")
        let dst = outDir.appendingPathComponent("status.json")
        do { try data.write(to: tmp); _ = rename(tmp.path, dst.path) } catch { log("status not written: \(error)") }
    }
}
let status = Status()

// ── 16 kHz mono ──
let RATE = 16000.0
let outFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: RATE, channels: 1, interleaved: false)!

final class Resampler {
    let conv: AVAudioConverter
    let from: AVAudioFormat
    init?(from: AVAudioFormat) {
        guard let c = AVAudioConverter(from: from, to: outFormat) else { return nil }
        c.downmix = true
        conv = c
        self.from = from
    }
    func convert(_ buf: AVAudioPCMBuffer) -> [Float] {
        let cap = AVAudioFrameCount(Double(buf.frameLength) * RATE / from.sampleRate) + 256
        guard let out = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: cap) else { return [] }
        var given = false
        var err: NSError? = nil
        _ = conv.convert(to: out, error: &err) { _, st in
            if given { st.pointee = .noDataNow; return nil }
            given = true
            st.pointee = .haveData
            return buf
        }
        guard err == nil, let ch = out.floatChannelData, out.frameLength > 0 else { return [] }
        return Array(UnsafeBufferPointer(start: ch[0], count: Int(out.frameLength)))
    }
}

// ── cutting on pauses ──
final class Segmenter {
    let source: String
    let frame = 320 // 20 ms
    var rest: [Float] = []
    var preroll: [[Float]] = []
    var active = false
    var samples: [Float] = []
    var speechFrames = 0
    var silence = 0
    var startMs: Int64 = 0
    var seq = 0
    var noise: Float = 0.002
    var level: Float = 0
    var heard = false
    let minS = 6.0, maxS = 25.0

    init(source: String) { self.source = source }

    func push(_ x: [Float]) {
        rest.append(contentsOf: x)
        var i = 0
        while rest.count - i >= frame {
            let f = Array(rest[i..<(i + frame)])
            i += frame
            step(f)
        }
        rest.removeFirst(i)
    }

    private func step(_ f: [Float]) {
        var sum: Float = 0
        for v in f { sum += v * v }
        let rms = (sum / Float(f.count)).squareRoot()
        level = max(rms, level * 0.9)
        // A floor that follows the room's noise slowly, so a fan is not « speech ».
        if rms < noise { noise = noise * 0.9 + rms * 0.1 } else { noise = noise * 0.999 + rms * 0.001 }
        let speech = rms > max(0.006, noise * 3.0)
        if speech { heard = true }
        if !active {
            preroll.append(f)
            if preroll.count > 15 { preroll.removeFirst() }
            if speech {
                active = true
                samples = preroll.flatMap { $0 }
                startMs = Int64(Date().timeIntervalSince1970 * 1000) - Int64(Double(samples.count) / RATE * 1000)
                preroll.removeAll()
                speechFrames = 1
                silence = 0
            }
            return
        }
        samples.append(contentsOf: f)
        if speech { speechFrames += 1; silence = 0 } else { silence += 1 }
        let dur = Double(samples.count) / RATE
        if (dur >= minS && silence >= 30) || dur >= maxS || (silence >= 100) { flush() }
    }

    func flush() {
        defer { active = false; samples = []; speechFrames = 0; silence = 0 }
        guard active, speechFrames >= 15 else { return }
        // Keep at most 0.3 s of the trailing pause.
        let keepTail = 15 * frame
        let cut = max(0, silence * frame - keepTail)
        let body = Array(samples.prefix(samples.count - min(cut, samples.count)))
        seq += 1
        let name = String(format: "%@-%06d-%lld.wav", source, seq, startMs)
        writeWav(body, to: chunksDir.appendingPathComponent(name))
        status.set { $0.chunks += 1 }
    }
}

func writeWav(_ s: [Float], to url: URL) {
    var d = Data()
    func u32(_ v: UInt32) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 4)) }
    func u16(_ v: UInt16) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 2)) }
    let bytes = UInt32(s.count * 2)
    d.append("RIFF".data(using: .ascii)!); u32(36 + bytes); d.append("WAVE".data(using: .ascii)!)
    d.append("fmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(UInt32(RATE)); u32(UInt32(RATE) * 2); u16(2); u16(16)
    d.append("data".data(using: .ascii)!); u32(bytes)
    var pcm = [Int16](repeating: 0, count: s.count)
    for (i, v) in s.enumerated() { pcm[i] = Int16(max(-1, min(1, v)) * 32767) }
    pcm.withUnsafeBufferPointer { d.append(Data(buffer: $0)) }
    let part = url.appendingPathExtension("part")
    do { try d.write(to: part); _ = rename(part.path, url.path) } catch { log("piece not written: \(error)") }
}

// ── the microphone ──
let micQueue = DispatchQueue(label: "kybernos.listen.mic")
let micSeg = Segmenter(source: "mic")
let engine = AVAudioEngine()
var micResampler: Resampler? = nil

func startMic() {
    let go = {
        let input = engine.inputNode
        let fmt = input.outputFormat(forBus: 0)
        guard fmt.sampleRate > 0, fmt.channelCount > 0, let rs = Resampler(from: fmt) else { status.set { $0.mic = "error"; $0.error = "no microphone" }; return }
        micResampler = rs
        input.installTap(onBus: 0, bufferSize: 4096, format: fmt) { buf, _ in
            let s = rs.convert(buf)
            micQueue.async { micSeg.push(s); let l = micSeg.level, h = micSeg.heard; status.set { $0.micLevel = l; $0.micHeard = h } }
        }
        do { try engine.start(); status.set { $0.mic = "ok" }; log("microphone on (\(Int(fmt.sampleRate)) Hz)") } catch { status.set { $0.mic = "error"; $0.error = "microphone: \(error.localizedDescription)" } }
    }
    switch AVCaptureDevice.authorizationStatus(for: .audio) {
    case .authorized: go()
    case .notDetermined:
        status.set { $0.mic = "asking" }
        AVCaptureDevice.requestAccess(for: .audio) { ok in DispatchQueue.main.async { if ok { go() } else { status.set { $0.mic = "denied" } } } }
    default: status.set { $0.mic = "denied" }
    }
}

// ── what the computer plays: a Core Audio process tap on every process, through a private aggregate device ──
let sysQueue = DispatchQueue(label: "kybernos.listen.sys")
let sysSeg = Segmenter(source: "sys")
var tapID = AudioObjectID(kAudioObjectUnknown)
var aggID = AudioObjectID(kAudioObjectUnknown)
var procID: AudioDeviceIOProcID? = nil

func defaultOutputUID() -> String? {
    var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyDefaultSystemOutputDevice, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var dev = AudioObjectID(0)
    var size = UInt32(MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &dev) == noErr else { return nil }
    addr.mSelector = kAudioDevicePropertyDeviceUID
    var uid: CFString = "" as CFString
    size = UInt32(MemoryLayout<CFString>.stride)
    let err = withUnsafeMutablePointer(to: &uid) { AudioObjectGetPropertyData(dev, &addr, 0, nil, &size, $0) }
    return err == noErr ? (uid as String) : nil
}

/** The audio process objects of the application `prefix` names (its bundle id, or a helper's that starts with it). */
func processObjects(matching prefix: String) -> [AudioObjectID] {
    var addr = AudioObjectPropertyAddress(mSelector: kAudioHardwarePropertyProcessObjectList, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var size: UInt32 = 0
    guard AudioObjectGetPropertyDataSize(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size) == noErr, size > 0 else { return [] }
    var ids = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &addr, 0, nil, &size, &ids) == noErr else { return [] }
    var out: [AudioObjectID] = []
    for id in ids {
        var a = AudioObjectPropertyAddress(mSelector: kAudioProcessPropertyBundleID, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
        var bid: CFString = "" as CFString
        var sz = UInt32(MemoryLayout<CFString>.stride)
        let err = withUnsafeMutablePointer(to: &bid) { AudioObjectGetPropertyData(id, &a, 0, nil, &sz, $0) }
        if err == noErr, (bid as String).hasPrefix(prefix) { out.append(id) }
    }
    return out
}

func startSystem() {
    var desc = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
    if let prefix = appFilter {
        let objs = processObjects(matching: prefix)
        if objs.isEmpty {
            // The application has not played anything yet (a browser makes its audio helper on the first sound): look again in two seconds.
            status.set { $0.system = "waiting-app" }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { if !stopping { startSystem() } }
            return
        }
        desc = CATapDescription(stereoMixdownOfProcesses: objs)
        status.set { $0.appFound = true }
    }
    desc.uuid = UUID()
    desc.isPrivate = true
    desc.muteBehavior = .unmuted
    desc.name = "Kybernos meeting"
    var err = AudioHardwareCreateProcessTap(desc, &tapID)
    guard err == noErr else { status.set { $0.system = "error"; $0.error = "system sound: tap refused (\(err))" }; return }
    var addr = AudioObjectPropertyAddress(mSelector: kAudioTapPropertyFormat, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
    var asbd = AudioStreamBasicDescription()
    var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
    err = AudioObjectGetPropertyData(tapID, &addr, 0, nil, &size, &asbd)
    guard err == noErr, let fmt = AVAudioFormat(streamDescription: &asbd), let rs = Resampler(from: fmt) else { status.set { $0.system = "error"; $0.error = "system sound: unknown format" }; return }
    guard let outUID = defaultOutputUID() else { status.set { $0.system = "error"; $0.error = "system sound: no output device" }; return }
    let agg: [String: Any] = [
        kAudioAggregateDeviceNameKey: "Kybernos meeting",
        kAudioAggregateDeviceUIDKey: "app.kybernos.listen." + UUID().uuidString,
        kAudioAggregateDeviceMainSubDeviceKey: outUID,
        kAudioAggregateDeviceIsPrivateKey: true,
        kAudioAggregateDeviceIsStackedKey: false,
        kAudioAggregateDeviceTapAutoStartKey: true,
        kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: outUID]],
        kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: desc.uuid.uuidString]]
    ]
    err = AudioHardwareCreateAggregateDevice(agg as CFDictionary, &aggID)
    guard err == noErr else { status.set { $0.system = "error"; $0.error = "system sound: device refused (\(err))" }; return }
    err = AudioDeviceCreateIOProcIDWithBlock(&procID, aggID, sysQueue) { _, inData, _, _, _ in
        guard let buf = AVAudioPCMBuffer(pcmFormat: fmt, bufferListNoCopy: inData, deallocator: nil) else { return }
        let s = rs.convert(buf)
        sysSeg.push(s)
        let l = sysSeg.level, h = sysSeg.heard
        status.set { $0.sysLevel = l; $0.sysHeard = h }
    }
    guard err == noErr, let pid = procID else { status.set { $0.system = "error"; $0.error = "system sound: no reader (\(err))" }; return }
    err = AudioDeviceStart(aggID, pid)
    guard err == noErr else { status.set { $0.system = "error"; $0.error = "system sound: not started (\(err))" }; return }
    status.set { $0.system = "ok" }
    log("system sound on (\(Int(fmt.sampleRate)) Hz, \(fmt.channelCount) ch)")
}

func stopSystem() {
    if aggID != kAudioObjectUnknown {
        if let pid = procID { AudioDeviceStop(aggID, pid); AudioDeviceDestroyIOProcID(aggID, pid) }
        AudioHardwareDestroyAggregateDevice(aggID)
        aggID = AudioObjectID(kAudioObjectUnknown)
    }
    if tapID != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tapID); tapID = AudioObjectID(kAudioObjectUnknown) }
}

// ── the red frame and the Stop bar (--frame) ──
final class FrameView: NSView {
    var caption = ""
    override func draw(_ dirtyRect: NSRect) {
        let red = NSColor(calibratedRed: 0.9, green: 0.2, blue: 0.18, alpha: 1)
        red.setStroke()
        let p = NSBezierPath(roundedRect: bounds.insetBy(dx: 3, dy: 3), xRadius: 10, yRadius: 10)
        p.lineWidth = 5
        p.stroke()
        guard !caption.isEmpty else { return }
        let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 12, weight: .semibold), .foregroundColor: NSColor.white]
        let size = (caption as NSString).size(withAttributes: attrs)
        let r = NSRect(x: 12, y: bounds.height - size.height - 12, width: size.width + 16, height: size.height + 6)
        red.setFill()
        NSBezierPath(roundedRect: r, xRadius: 5, yRadius: 5).fill()
        (caption as NSString).draw(at: NSPoint(x: r.minX + 8, y: r.minY + 3), withAttributes: attrs)
    }
}

final class StopTarget: NSObject {
    @objc func stop() { status.set { $0.stoppedBy = "user" }; shutdown("stopped from the bar") }
}
let stopTarget = StopTarget()
var frameWindow: NSWindow? = nil
var barPanel: NSPanel? = nil

func makeFrame() {
    let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 10, height: 10), styleMask: .borderless, backing: .buffered, defer: false)
    w.isOpaque = false
    w.backgroundColor = .clear
    w.hasShadow = false
    w.ignoresMouseEvents = true
    w.level = .statusBar
    w.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenAuxiliary]
    let v = FrameView(frame: w.contentView?.bounds ?? .zero)
    v.autoresizingMask = [.width, .height]
    v.caption = uiFr ? "Kaby écoute" : "Kaby is listening"
    w.contentView = v
    frameWindow = w

    let what = label.isEmpty ? (appFilter == nil ? (uiFr ? "l’ordinateur" : "the computer") : (uiFr ? "cette fenêtre" : "this window")) : "« \(label) »"
    let text = NSTextField(labelWithString: (uiFr ? "Kaby écoute " : "Kaby is listening to ") + what)
    text.font = NSFont.systemFont(ofSize: 13, weight: .medium)
    let dot = NSTextField(labelWithString: "●")
    dot.textColor = NSColor(calibratedRed: 0.9, green: 0.2, blue: 0.18, alpha: 1)
    let button = NSButton(title: uiFr ? "Arrêter" : "Stop", target: stopTarget, action: #selector(StopTarget.stop))
    button.bezelStyle = .rounded
    let row = NSStackView(views: [dot, text, button])
    row.orientation = .horizontal
    row.spacing = 8
    row.edgeInsets = NSEdgeInsets(top: 6, left: 14, bottom: 6, right: 8)
    let fit = row.fittingSize
    let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: fit.width, height: fit.height), styleMask: [.nonactivatingPanel, .borderless], backing: .buffered, defer: false)
    p.isOpaque = false
    p.backgroundColor = .clear
    p.level = .statusBar
    p.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary]
    p.hidesOnDeactivate = false
    let box = NSVisualEffectView(frame: NSRect(origin: .zero, size: fit))
    box.material = .popover
    box.state = .active
    box.wantsLayer = true
    box.layer?.cornerRadius = fit.height / 2
    box.layer?.masksToBounds = true
    row.frame = box.bounds
    box.addSubview(row)
    p.contentView = box
    barPanel = p
    placeBar(on: NSScreen.screens.first)
    p.orderFrontRegardless()
    placeFrame()
}

/** The bar goes at the top of the screen where the frame is (the screen with the menu bar when the whole computer is heard). */
var barScreen: NSScreen? = nil
func placeBar(on screen: NSScreen?) {
    guard let p = barPanel, let screen = screen, screen !== barScreen else { return }
    barScreen = screen
    let f = screen.visibleFrame
    p.setFrameOrigin(NSPoint(x: f.midX - p.frame.width / 2, y: f.maxY - p.frame.height - 8))
}

/** Puts the frame on the heard application's largest window on screen, or around the whole main screen. Window bounds need no screen recording. */
func placeFrame() {
    guard let w = frameWindow, let main = NSScreen.screens.first else { return }
    guard let prefix = appFilter else { w.setFrame(main.frame, display: true); w.orderFrontRegardless(); return }
    let pids = Set(NSWorkspace.shared.runningApplications.filter { ($0.bundleIdentifier ?? "").hasPrefix(prefix) }.map { $0.processIdentifier })
    let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
    var best: CGRect? = nil
    for info in list {
        guard let pid = info[kCGWindowOwnerPID as String] as? Int32, pids.contains(pid),
              (info[kCGWindowLayer as String] as? Int) == 0,
              let b = info[kCGWindowBounds as String] as? [String: Any], let r = CGRect(dictionaryRepresentation: b as CFDictionary),
              r.width > 120, r.height > 90 else { continue }
        if best == nil || r.width * r.height > best!.width * best!.height { best = r }
    }
    guard let r = best else { w.orderOut(nil); return }
    // Core Graphics counts from the top of the main screen, AppKit from its bottom.
    let cocoa = NSRect(x: r.minX - 4, y: main.frame.height - r.maxY - 4, width: r.width + 8, height: r.height + 8)
    if w.frame != cocoa { w.setFrame(cocoa, display: true) }
    w.orderFrontRegardless()
    let mid = NSPoint(x: cocoa.midX, y: cocoa.midY)
    placeBar(on: NSScreen.screens.first(where: { $0.frame.contains(mid) }) ?? main)
}

// ── stopping ──
var stopping = false
func shutdown(_ why: String) {
    if stopping { return }
    stopping = true
    log("stopping: " + why)
    if wantMic { engine.inputNode.removeTap(onBus: 0); engine.stop() }
    stopSystem()
    micQueue.sync { micSeg.flush() }
    sysQueue.sync { sysSeg.flush() }
    status.set { $0.state = "stopped" }
    status.write()
    exit(0)
}

signal(SIGTERM, SIG_IGN)
signal(SIGINT, SIG_IGN)
let sigs = [SIGTERM, SIGINT].map { s -> DispatchSourceSignal in
    let src = DispatchSource.makeSignalSource(signal: s, queue: .main)
    src.setEventHandler { shutdown("signal") }
    src.resume()
    return src
}

let stopFile = outDir.appendingPathComponent("stop").path
let aliveFile = outDir.appendingPathComponent("alive").path
let timer = DispatchSource.makeTimerSource(queue: .main)
timer.schedule(deadline: .now() + 1, repeating: 1)
timer.setEventHandler {
    if FileManager.default.fileExists(atPath: stopFile) { shutdown("asked"); return }
    if wantFrame { placeFrame() }
    if let a = try? FileManager.default.attributesOfItem(atPath: aliveFile), let m = a[.modificationDate] as? Date {
        if Date().timeIntervalSince(m) > 30 { shutdown("host gone"); return }
    } else if Date().timeIntervalSince(status.started) > 30 { shutdown("host never seen"); return }
    status.write()
}
timer.resume()

if wantMic { startMic() }
if wantSystem { startSystem() }
status.set { s in
    let micOk = !wantMic || s.mic == "ok" || s.mic == "asking"
    let sysOk = !wantSystem || s.system == "ok" || s.system == "waiting-app"
    s.state = (micOk || sysOk) ? "listening" : "error"
}
status.write()
_ = sigs
// An application run loop (not dispatchMain) so the frame and the bar can be drawn; no Dock icon (LSUIElement), never activated.
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
if wantFrame { DispatchQueue.main.async { makeFrame() } }
app.run()
