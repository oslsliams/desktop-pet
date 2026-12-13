// Push-to-talk for the pet: turns what you say into text with Apple's speech recognizer,
// ON THIS MAC ONLY (requiresOnDeviceRecognition). If on-device recognition isn't available for
// your language, it says so and does nothing: speech is never sent to a server.
//
// Audio lives only in memory buffers handed straight to the recognizer. Nothing is recorded or
// written to disk. The microphone is only open between "start" and "stop" (or 15 seconds, or a
// pause after you speak); the app shows a red mic badge on the pet for exactly that time.
//
// The app starts this helper when you turn voice on and press the push-to-talk key, and it quits
// by itself after 3 idle minutes or when the app goes away.
//
// Protocol: one JSON object per line.
//   in : {"cmd": "start"}  {"cmd": "stop"}  {"cmd": "cancel"}
//   out: {"ready": true, "available": true|false, "reason": "..."}
//        {"state": "listening"} | {"state": "idle"}
//        {"partial": "text so far"} {"final": "text"} {"error": "denied"|"unavailable"|"busy"|"other", "detail": "..."}
import AVFoundation
import Foundation
import Speech

let parentPid = CommandLine.arguments.count > 1 ? pid_t(CommandLine.arguments[1]) ?? 0 : 0
let out = FileHandle.standardOutput
let lock = NSLock()

func emit(_ obj: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: obj) else { return }
  lock.lock(); out.write(data); out.write("\n".data(using: .utf8)!); lock.unlock()
}

nonisolated(unsafe) var lastUse = Date()
func startWatchdog() {
  Thread.detachNewThread {
    while true {
      Thread.sleep(forTimeInterval: 5)
      if getppid() == 1 || (parentPid > 0 && kill(parentPid, 0) != 0) { exit(0) }
      if Date().timeIntervalSince(lastUse) > 180 { exit(0) }
    }
  }
}

final class Listener: @unchecked Sendable {
  let engine = AVAudioEngine()
  var recognizer: SFSpeechRecognizer?
  var request: SFSpeechAudioBufferRecognitionRequest?
  var task: SFSpeechRecognitionTask?
  var best = ""
  var finished = false
  var capTimer: DispatchWorkItem?
  var pauseTimer: DispatchWorkItem?

  func availability() -> (Bool, String) {
    guard let r = SFSpeechRecognizer() else { return (false, "no recognizer for this language") }
    guard r.supportsOnDeviceRecognition else { return (false, "on-device speech isn't available for this language") }
    recognizer = r
    return (true, "")
  }

  func authorize(_ done: @escaping (Bool) -> Void) {
    SFSpeechRecognizer.requestAuthorization { status in
      guard status == .authorized else { return done(false) }
      AVCaptureDevice.requestAccess(for: .audio) { ok in done(ok) }
    }
  }

  func start() {
    lastUse = Date()
    if task != nil { return emit(["error": "busy"]) }
    authorize { ok in
      DispatchQueue.main.async {
        guard ok else { return emit(["error": "denied", "detail": "Allow Microphone and Speech Recognition for Desktop Pet in System Settings → Privacy & Security."]) }
        self.begin()
      }
    }
  }

  private func begin() {
    guard let r = recognizer, r.isAvailable else { return emit(["error": "unavailable"]) }
    let req = SFSpeechAudioBufferRecognitionRequest()
    req.requiresOnDeviceRecognition = true // never leaves this Mac
    req.shouldReportPartialResults = true
    request = req
    best = ""
    finished = false
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in req.append(buffer) }
    do {
      engine.prepare()
      try engine.start()
    } catch {
      input.removeTap(onBus: 0)
      request = nil
      return emit(["error": "other", "detail": "couldn't open the microphone"])
    }
    emit(["state": "listening"])
    task = r.recognitionTask(with: req) { result, error in
      if let result {
        self.best = result.bestTranscription.formattedString
        emit(["partial": self.best])
        // A short pause after you've said something ends it (push-to-talk without holding a key).
        self.pauseTimer?.cancel()
        let p = DispatchWorkItem { self.stop() }
        self.pauseTimer = p
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.6, execute: p)
        if result.isFinal { self.finish() }
      } else if error != nil {
        self.finish()
      }
    }
    // Never listen longer than 15 seconds.
    let cap = DispatchWorkItem { self.stop() }
    capTimer = cap
    DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: cap)
  }

  /** Stop listening; the recognizer delivers its final text. */
  func stop() {
    guard request != nil else { return }
    closeMic()
    request?.endAudio()
    // If no final result arrives, finish with what we have.
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { self.finish() }
  }

  func cancel() {
    closeMic()
    task?.cancel()
    best = ""
    finish()
  }

  private func closeMic() {
    capTimer?.cancel()
    pauseTimer?.cancel()
    if engine.isRunning {
      engine.stop()
      engine.inputNode.removeTap(onBus: 0)
    }
    emit(["state": "idle"])
  }

  private func finish() {
    if finished { return }
    finished = true
    closeMic()
    task = nil
    request = nil
    emit(["final": best])
    best = ""
    lastUse = Date()
  }
}

let listener = Listener()
let (available, reason) = listener.availability()
emit(["ready": true, "available": available, "reason": reason])
startWatchdog()

Thread.detachNewThread {
  while let line = readLine() {
    guard let data = line.data(using: .utf8),
          let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let cmd = msg["cmd"] as? String else { continue }
    DispatchQueue.main.async {
      guard available else { return emit(["error": "unavailable", "detail": reason]) }
      switch cmd {
      case "start": listener.start()
      case "stop": listener.stop()
      case "cancel": listener.cancel()
      default: break
      }
    }
  }
  exit(0)
}

RunLoop.main.run()
