// Lifts the foreground subject out of each image with Apple Vision and writes a
// transparent PNG. Usage: matte <out-dir> [--crop] [--erode <px>] <image> [<image> ...]
// Without --crop the output keeps the source canvas size, so video frames and
// app layouts stay aligned. With --crop it trims to the subject's bounds.
// --erode pulls the matte edge in by <px> (default 1.5) and re-feathers it, which
// removes the light fringe the ivory studio backdrop leaves on hair and hands, so
// cutouts sit cleanly on black as well as white.
import AppKit
import CoreImage
import CoreImage.CIFilterBuiltins
import Foundation
import Vision

var args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 2 else { fatalError("usage: matte <out-dir> [--crop] [--erode px] <image>...") }
let outDir = URL(fileURLWithPath: args.removeFirst(), isDirectory: true)
var crop = false
var erode: Float = 1.5
while let flag = args.first, flag.hasPrefix("--") {
  args.removeFirst()
  if flag == "--crop" { crop = true }
  if flag == "--erode", let value = args.first, let px = Float(value) { erode = px; args.removeFirst() }
}
try FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)
let context = CIContext()

for path in args {
  let input = URL(fileURLWithPath: path)
  guard let image = CIImage(contentsOf: input) else { print("skip (unreadable)", path); continue }
  let handler = VNImageRequestHandler(ciImage: image)
  let request = VNGenerateForegroundInstanceMaskRequest()
  try handler.perform([request])
  guard let observation = request.results?.first else { print("skip (no subject)", path); continue }

  let maskBuffer = try observation.generateScaledMaskForImage(forInstances: observation.allInstances, from: handler)
  var mask = CIImage(cvPixelBuffer: maskBuffer)
  if erode > 0 {
    let shrink = CIFilter.morphologyMinimum()
    shrink.inputImage = mask
    shrink.radius = erode
    let soften = CIFilter.gaussianBlur()
    soften.inputImage = shrink.outputImage!.clampedToExtent()
    soften.radius = erode * 0.6
    mask = soften.outputImage!.cropped(to: image.extent)
  }
  let blend = CIFilter.blendWithMask()
  blend.inputImage = image
  blend.backgroundImage = CIImage.empty()
  blend.maskImage = mask
  var output = blend.outputImage!.cropped(to: image.extent)

  if crop {
    // Trim to the subject: scan the Vision mask for its non-empty bounds.
    let maskCG = context.createCGImage(CIImage(cvPixelBuffer: maskBuffer), from: image.extent)!
    let bytes = CFDataGetBytePtr(maskCG.dataProvider!.data)!
    let rowBytes = maskCG.bytesPerRow, pixelBytes = maskCG.bitsPerPixel / 8
    var minX = maskCG.width, minY = maskCG.height, maxX = 0, maxY = 0
    for y in 0..<maskCG.height {
      for x in 0..<maskCG.width where bytes[y * rowBytes + x * pixelBytes] > 8 {
        minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
      }
    }
    // CG rows run top-down; Core Image coordinates run bottom-up.
    let rect = CGRect(x: CGFloat(minX), y: image.extent.height - CGFloat(maxY + 1),
                      width: CGFloat(maxX - minX + 1), height: CGFloat(maxY - minY + 1))
    output = output.cropped(to: rect)
  }

  guard let cg = context.createCGImage(output, from: output.extent) else { continue }
  let name = input.deletingPathExtension().lastPathComponent + ".png"
  try NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:])!
    .write(to: outDir.appendingPathComponent(name))
  print("ok", name, cg.width, cg.height)
}
