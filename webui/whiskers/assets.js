import { digest } from "./catalogue.js";

export async function vectorAsset(document, page, box, exclusions) {
  const asset = await document.capturePage(page, box, exclusions);
  if (asset.media_type !== "image/svg+xml")
    throw new Error(
      "Expected retained vector artwork, not a raster substitute.",
    );
  const hash = await digest(asset.bytes);
  let binary = "";
  for (let offset = 0; offset < asset.bytes.length; offset += 16384) {
    binary += String.fromCharCode(
      ...asset.bytes.subarray(offset, offset + 16384),
    );
  }
  return {
    path: "assets/figures/" + hash + ".svg",
    media_type: asset.media_type,
    base64: btoa(binary),
    sha256: hash,
    unmatchedText: asset.unmatchedText ?? 0,
  };
}
