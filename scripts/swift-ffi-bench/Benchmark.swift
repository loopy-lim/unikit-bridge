import Foundation

@_silgen_name("unikit_calculator_init")
func unikit_calculator_init()

@_silgen_name("unikit_ffi_invoke_json")
func unikit_ffi_invoke_json(
    _ payload: UnsafePointer<UInt8>?, _ payloadLen: UInt, _ outLen: UnsafeMutablePointer<UInt>?
) -> UnsafeMutablePointer<UInt8>?

@_silgen_name("unikit_ffi_invoke_frame")
func unikit_ffi_invoke_frame(
    _ payload: UnsafePointer<UInt8>?,
    _ payloadLen: UInt,
    _ outLen: UnsafeMutablePointer<UInt>?
) -> UnsafeMutablePointer<UInt8>?

@_silgen_name("unikit_ffi_invoke_frame_into")
func unikit_ffi_invoke_frame_into(
    _ payload: UnsafePointer<UInt8>?,
    _ payloadLen: UInt,
    _ buffer: UnsafeMutablePointer<UInt8>?,
    _ capacity: UInt,
    _ outLen: UnsafeMutablePointer<UInt>?
) -> UInt

@_silgen_name("unikit_ffi_free")
func unikit_ffi_free(_ ptr: UnsafeMutablePointer<UInt8>?, _ len: UInt)

struct BenchResult {
    let label: String
    let avg: Double
    let p50: Double
    let p99: Double

    var opsPerSecond: Double { 1_000_000_000 / avg }
}

let iterations = Int(ProcessInfo.processInfo.environment["UNIKIT_BENCH_ITERATIONS"] ?? "100000")!
let warmup = Int(ProcessInfo.processInfo.environment["UNIKIT_BENCH_WARMUP"] ?? "1000")!
let jsonOnly = CommandLine.arguments.contains("--json")

func measure(_ label: String, _ block: () -> Void) -> BenchResult {
    for _ in 0..<warmup { block() }
    var times: [Double] = []
    times.reserveCapacity(iterations)
    for _ in 0..<iterations {
        let start = DispatchTime.now().uptimeNanoseconds
        block()
        times.append(Double(DispatchTime.now().uptimeNanoseconds - start))
    }
    times.sort()
    return BenchResult(
        label: label,
        avg: times.reduce(0, +) / Double(times.count),
        p50: times[Int(Double(times.count - 1) * 0.50)],
        p99: times[Int(Double(times.count - 1) * 0.99)]
    )
}

func formatNanos(_ ns: Double) -> String {
    if ns >= 1_000_000 { return String(format: "%.2f ms", ns / 1_000_000) }
    if ns >= 1_000 { return String(format: "%.2f µs", ns / 1_000) }
    return String(format: "%.0f ns", ns)
}

func checkFrame(_ bytes: UnsafePointer<UInt8>, _ length: UInt) {
    // Success header followed by postcard zigzag(100).
    precondition(length == 10 && bytes[0] == 1 && bytes[8] == 0xc8 && bytes[9] == 0x01)
}

let jsonRequest = Data(#"{"command":"addNumbers","args":{"a":42,"b":58}}"#.utf8)
// [command_id=1 LE][postcard zigzag(42)][postcard zigzag(58)]
let frameRequest: [UInt8] = [0x01, 0x00, 0x54, 0x74]

func jsonCall(_ request: Data, decode: Bool) {
    request.withUnsafeBytes { raw in
        var length: UInt = 0
        let response = unikit_ffi_invoke_json(raw.bindMemory(to: UInt8.self).baseAddress, UInt(raw.count), &length)!
        defer { unikit_ffi_free(response, length) }
        precondition(length > 0)
        if decode {
            let data = Data(bytesNoCopy: response, count: Int(length), deallocator: .none)
            let parsed = try! JSONSerialization.jsonObject(with: data) as! [String: Any]
            let result = parsed["result"] as? [String: Any]
            precondition(parsed["ok"] as? Bool == true && result?["value"] as? Int == 100)
        }
    }
}

func foundationJSONCall() {
    let payload: [String: Any] = ["command": "addNumbers", "args": ["a": 42, "b": 58]]
    jsonCall(try! JSONSerialization.data(withJSONObject: payload), decode: true)
}

func frameAllocCall(validate: Bool = false) {
    frameRequest.withUnsafeBytes { raw in
        var outLen: UInt = 0
        let response = unikit_ffi_invoke_frame(
            raw.bindMemory(to: UInt8.self).baseAddress,
            UInt(raw.count),
            &outLen
        )
        precondition(response != nil && outLen >= 9)
        if validate { checkFrame(response!, outLen) }
        unikit_ffi_free(response, outLen)
    }
}

var reusable = [UInt8](repeating: 0, count: 64)
func frameIntoCall(probe: Bool, validate: Bool = false) {
    frameRequest.withUnsafeBytes { requestRaw in
        reusable.withUnsafeMutableBytes { outputRaw in
            let request = requestRaw.bindMemory(to: UInt8.self)
            let output = outputRaw.bindMemory(to: UInt8.self)
            var outLen: UInt = 0
            if probe {
                let result = unikit_ffi_invoke_frame_into(
                    request.baseAddress,
                    UInt(request.count),
                    nil,
                    0,
                    &outLen
                )
                precondition(result == 0 && outLen <= UInt(output.count))
            }
            let written = unikit_ffi_invoke_frame_into(
                request.baseAddress,
                UInt(request.count),
                output.baseAddress,
                UInt(output.count),
                &outLen
            )
            precondition(written != UInt.max && written == outLen)
            if validate { checkFrame(output.baseAddress!, written) }
        }
    }
}

// Matches UnikitJSIBridge.cpp: try the common small response in one call,
// then retry with the exact required capacity only when the stack-sized buffer
// is too small. The Rust FFI caches that oversized response, so the handler is
// still executed exactly once.
var stackFirstBuffer = [UInt8](repeating: 0, count: 512)
func frameStackFirstCall(validate: Bool = false) {
    frameRequest.withUnsafeBytes { requestRaw in
        let request = requestRaw.bindMemory(to: UInt8.self)
        var outLen: UInt = 0
        let written = stackFirstBuffer.withUnsafeMutableBytes { outputRaw in
            let output = outputRaw.bindMemory(to: UInt8.self)
            return unikit_ffi_invoke_frame_into(
                request.baseAddress,
                UInt(request.count),
                output.baseAddress,
                UInt(output.count),
                &outLen
            )
        }

        guard written == UInt.max else {
            precondition(written == outLen)
            if validate { checkFrame(stackFirstBuffer, written) }
            return
        }

        var exactBuffer = [UInt8](repeating: 0, count: Int(outLen))
        let retried = exactBuffer.withUnsafeMutableBytes { outputRaw in
            let output = outputRaw.bindMemory(to: UInt8.self)
            return unikit_ffi_invoke_frame_into(
                request.baseAddress,
                UInt(request.count),
                output.baseAddress,
                UInt(output.count),
                &outLen
            )
        }
        precondition(retried != UInt.max && retried == outLen)
        if validate { checkFrame(exactBuffer, retried) }
    }
}

// Correctness gate before timing.
unikit_calculator_init()
jsonCall(jsonRequest, decode: true)
foundationJSONCall()
frameAllocCall(validate: true)
frameIntoCall(probe: false, validate: true)
frameIntoCall(probe: true, validate: true)
frameStackFirstCall(validate: true)

let rawJSON = measure("JSON pre-encoded bytes + owned alloc/free") { jsonCall(jsonRequest, decode: false) }
let frameAlloc = measure("Frame alloc/free") { frameAllocCall() }
let frameInto = measure("Frame caller buffer (reused)") { frameIntoCall(probe: false) }
let frameProbeInto = measure("Frame probe + caller buffer") { frameIntoCall(probe: true) }
let frameStackFirst = measure("Frame 512-byte reused buffer + retry if needed") {
    frameStackFirstCall()
}
let fullJSON = measure("Foundation JSON encode + FFI + decode") { foundationJSONCall() }

let results = [rawJSON, frameAlloc, frameInto, frameProbeInto, frameStackFirst, fullJSON]
let report: [String: Any] = [
    "schemaVersion": 1,
    "benchmark": "swift-rust-ffi-addNumbers",
    "timestamp": ISO8601DateFormatter().string(from: Date()),
    "iterations": iterations,
    "warmup": warmup,
    "request": ["command": "addNumbers", "a": 42, "b": 58, "expected": 100],
    "results": results.map { result in
        [
            "label": result.label,
            "avgNs": result.avg,
            "p50Ns": result.p50,
            "p99Ns": result.p99,
            "opsPerSecond": result.opsPerSecond,
        ]
    },
]
let reportData = try! JSONSerialization.data(withJSONObject: report, options: [.sortedKeys])
let reportJSON = String(data: reportData, encoding: .utf8)!

if jsonOnly {
    print(reportJSON)
} else {
    print("unikit Swift ↔ Rust FFI ladder")
    print("same command: addNumbers(42, 58) = 100; \(iterations) iterations, \(warmup) warmup")
    print(String(repeating: "-", count: 92))
    for result in results {
        let name = result.label.padding(toLength: 48, withPad: " ", startingAt: 0)
        print("\(name) avg \(formatNanos(result.avg))  p50 \(formatNanos(result.p50))  p99 \(formatNanos(result.p99))")
    }
    print(String(repeating: "-", count: 92))
    print("UNIKIT_BENCH_JSON=\(reportJSON)")
}
