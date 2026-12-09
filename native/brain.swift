// The pet's "big brain": Apple's on-device language model (macOS 26+, Apple Intelligence on).
// No network, no API key, nothing to download: the model ships with macOS and runs on the
// Neural Engine in a system process.
//
// The app starts this helper only when you ask the pet something, and it quits on its own
// after a few idle minutes (or as soon as the app goes away), so it costs nothing otherwise.
//
// Protocol: one JSON object per line.
//   in : {"id": "1", "prompt": "...", "instructions": "..."}   ask (instructions reset the chat)
//        {"reset": true, "instructions": "..."}                  start a fresh chat
//   out: {"ready": true, "available": true|false, "reason": "..."}
//        {"id": "1", "text": "<everything so far>"}             streamed, cumulative
//        {"id": "1", "done": true, "text": "..."}
//        {"id": "1", "error": "guardrail"|"context"|"unavailable"|"other", "detail": "..."}
import Foundation
import FoundationModels

let parentPid = CommandLine.arguments.count > 1 ? pid_t(CommandLine.arguments[1]) ?? 0 : 0
let out = FileHandle.standardOutput
let lock = NSLock()

func emit(_ obj: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: obj) else { return }
  lock.lock(); out.write(data); out.write("\n".data(using: .utf8)!); lock.unlock()
}

// Quit if the app dies (re-parented to launchd) or after 4 idle minutes.
nonisolated(unsafe) var lastUse = Date()
func startWatchdog() {
  Thread.detachNewThread {
    while true {
      Thread.sleep(forTimeInterval: 5)
      if getppid() == 1 || (parentPid > 0 && kill(parentPid, 0) != 0) { exit(0) }
      if Date().timeIntervalSince(lastUse) > 240 { exit(0) }
    }
  }
}

actor Brain {
  var session: LanguageModelSession?
  var instructions = ""
  var busy: Task<Void, Never>?

  func reset(_ text: String) {
    instructions = text
    session = LanguageModelSession(instructions: text)
    session?.prewarm()
  }

  func ask(id: String, prompt: String, instructions newInstr: String?) async {
    if let i = newInstr, i != instructions || session == nil { reset(i) }
    if session == nil { reset(instructions) }
    await run(id: id, prompt: prompt, retried: false)
  }

  private func run(id: String, prompt: String, retried: Bool) async {
    guard let s = session else { return }
    let opts = GenerationOptions(temperature: 0.6, maximumResponseTokens: 160)
    var text = ""
    do {
      let stream = s.streamResponse(to: prompt, options: opts)
      for try await part in stream {
        text = part.content
        emit(["id": id, "text": text])
      }
      emit(["id": id, "done": true, "text": text])
    } catch let e as LanguageModelSession.GenerationError {
      switch e {
      case .exceededContextWindowSize:
        // The chat got too long for the model: start over (keeping the persona) and retry once.
        reset(instructions)
        if !retried { await run(id: id, prompt: prompt, retried: true) } else { emit(["id": id, "error": "context"]) }
      case .guardrailViolation, .refusal:
        reset(instructions)
        emit(["id": id, "error": "guardrail"])
      case .assetsUnavailable:
        emit(["id": id, "error": "unavailable"])
      default:
        emit(["id": id, "error": "other", "detail": String(describing: e)])
      }
    } catch {
      emit(["id": id, "error": "other", "detail": String(describing: error)])
    }
  }
}

@main
struct Main {
  static func main() async {
    startWatchdog()
    let model = SystemLanguageModel.default
    switch model.availability {
    case .available:
      emit(["ready": true, "available": true])
    case .unavailable(let why):
      emit(["ready": true, "available": false, "reason": String(describing: why)])
      exit(0)
    }
    let brain = Brain()
    // Read stdin line by line on a background thread; hand each request to the actor in order.
    let lines = AsyncStream<String> { cont in
      Thread.detachNewThread {
        while let line = readLine(strippingNewline: true) { cont.yield(line) }
        cont.finish()
      }
    }
    for await line in lines {
      lastUse = Date()
      guard let data = line.data(using: .utf8),
            let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { continue }
      if msg["reset"] as? Bool == true {
        await brain.reset(msg["instructions"] as? String ?? "")
        continue
      }
      guard let id = msg["id"] as? String, let prompt = msg["prompt"] as? String else { continue }
      await brain.ask(id: id, prompt: prompt, instructions: msg["instructions"] as? String)
      lastUse = Date()
    }
    exit(0)
  }
}
