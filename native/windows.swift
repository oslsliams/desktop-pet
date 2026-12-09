// Streams the positions of visible app windows as JSON lines, but only when they change.
// Only bounds, ids and the owning app's name are read (no window titles, no screen
// contents), which macOS allows without Screen Recording permission.
// Polls 4x a second while windows are moving, and slows to ~2x a second once
// everything has been still for a few seconds (each wake-up costs battery).
// Usage: windows-helper <pid-to-ignore>
import CoreGraphics
import Foundation

let ignorePid = CommandLine.arguments.count > 1 ? Int(CommandLine.arguments[1]) ?? -1 : -1
setvbuf(stdout, nil, _IOLBF, 0)

var last = ""
var stillFor = 0

while true {
  // The app is gone (we were re-parented to launchd): stop instead of lingering.
  if getppid() == 1 { exit(0) }
  var out: [[String: Any]] = []
  if let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] {
    for w in list {
      guard (w[kCGWindowLayer as String] as? Int) == 0,
            let pid = w[kCGWindowOwnerPID as String] as? Int, pid != ignorePid,
            let b = w[kCGWindowBounds as String] as? [String: Any],
            let x = b["X"] as? Double, let y = b["Y"] as? Double,
            let width = b["Width"] as? Double, let height = b["Height"] as? Double,
            width >= 120, height >= 60,
            ((w[kCGWindowAlpha as String] as? Double) ?? 1) > 0.1
      else { continue }
      let app = (w[kCGWindowOwnerName as String] as? String) ?? ""
      out.append(["id": (w[kCGWindowNumber as String] as? Int) ?? 0, "x": Int(x), "y": Int(y), "w": Int(width), "h": Int(height), "app": app])
    }
  }
  if let data = try? JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]), let s = String(data: data, encoding: .utf8) {
    if s != last {
      last = s
      stillFor = 0
      print(s)
    } else {
      stillFor += 1
    }
  }
  usleep(stillFor > 12 ? 450_000 : 250_000)
}
