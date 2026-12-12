// Kybernos Listen: hears a meeting on this Mac and leaves short WAV pieces in a folder, for the kybernos-call host to transcribe.
//
//   KybernosListen --out <dir> [--mic 0|1] [--system 0|1]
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

setvbuf(stdout, nil, _IOLBF, 0)

func log(_ s: String) { FileHandle.standardError.write(("[listen] " + s + "\n").data(using: .utf8)!) }

// ── options ──
var outPath: String? = nil
var wantMic = true
var wantSystem = true
do {
    var args = Array(CommandLine.arguments.dropFirst())
    while !args.isEmpty {
        let a = args.removeFirst()
        switch a {
        case "--out": outPath = args.isEmpty ? nil : args.removeFirst()
        case "--mic": wantMic = (args.isEmpty ? "1" : args.removeFirst()) != "0"
        case "--system": wantSystem = (args.isEmpty ? "1" : args.removeFirst()) != "0"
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

func startSystem() {
    let desc = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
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
    let sysOk = !wantSystem || s.system == "ok"
    s.state = (micOk || sysOk) ? "listening" : "error"
}
status.write()
_ = sigs
dispatchMain()
