// Reviewed outline fingerprints (glyph-identity.js outlineFingerprint) and the
// text each glyph shape depicts. Add an entry only after a person has compared
// the drawn glyph with the original; record where it was confirmed.
export default Object.freeze({
  // ChemTimes (TrueType subset, WinAnsi; ToUnicode maps the slots to À and Ö):
  // the standard-state sign ⦵ of ΔH⦵, full size (gid 131, printed "À") in IB
  // Chemistry HL paper 1 TZ2 May 2024 p8 Q17, and small (gid 142, "Ö") in IB
  // Chemistry HL paper 1 TZ1 November 2023 p8. Rendered and compared by Claude
  // on 2026-12-22; awaiting the owner's confirmation.
  "d49146aaf0d991582122cd940fcb7b37120c33ba6145752bd7078141dbfa7803": "\u29b5",
  "a9977ed7dae2ba34c1dac5fd58634447d843acf25eaa33cd8c9e4db521cb184f": "\u29b5",
  // Monotype Sorts check mark and ballot X (TrueType subset without cmap or
  // glyph names). Rendered and confirmed in Cambridge 0654_m24_qp_12 Q21.
  "0ba6876cc599df904f7e5f08a18d3fffa1367677ead6e605ba1db6b62dde8a6b": "\u2713",
  "7ea46a418aec27e312ba9e3feeb07f29cbd35a788c0cac02f347df40d3ab784d": "\u2717",
  // Wingdings-Regular TrueType subset (Identity-H, no cmap, post or name table,
  // ToUnicode maps only a space): check mark (gid 57) and ballot X (gid 56).
  // Confirmed against the printed key "✓ = needed" / "✗ = not needed" in
  // Cambridge 0654_y17_qp_2 Q31 (page 13).
  "5440d06449b44ec7896dabd3b387835592757e634a6a3d9fb42ea5c3df10e89b": "\u2713",
  "57da1183fffa4192fb4575a5816774cd9f4f680a589a8fdde83da93013096f46": "\u2717",
  // Arabic CFF glyphs without ToUnicode or names (CID font "AllAndNone2"):
  // lam-alef ligatures, alef with hamza and positional letter forms. Drawn from
  // their outlines, checked against the words they occur in, and confirmed by
  // the owner on 2026-12-20, in Cambridge 8680_s25_qp_22 (also 8680_w24_qp_22).
  "397208ed01f51010ec559bd8098d2f0134cad3a2f7b0898151a7e73a4b5fe20a": "\u0644\u0627", // لا: لاقت, بدلاً, لا يعرف
  "d64b25cdeed07413f9a9bbe4632509f31cbf94c9ea372dc51dc0990f375357da": "\u0644\u0627", // لا: علاج
  "75fb25acaad331114309d8f214a55ac7dcd384934bc14ff4f85a934d565d8745": "\u0644\u0627", // لا (bold): ثلاثة
  "f319a42a52423afece7ed1670cd8fa72bb0bb14712075d7c08e889a3909f3a41": "\u0644\u0622", // لآ: الآتية
  "988e8bc445afd3a8d3c001f840f5816b3ad75195157a1184278f44a9b0985c07": "\u0644\u0623", // لأ: الأسئلة, الأمراض
  "8538601498a483f6595f0c95625cc1405b552a464eb68617ce6d7dd44f002342": "\u0644\u0623", // لأ (bold): الأسئلة
  "726c5dd079611c76b847ecc2f5b8375f920798ebb401c01b7a560a9914b4d7de": "\u0644\u0625", // لإ: الإجابات
  "596bd7ca8fc5c19af1682bd34a4dcb2dc9b22926afc15a2ed7d30eb433481a66": "\u0623", // أ: اقرأ, أجب, أعد
  "17e5006adad99032d733b01f254e9f2a09d47aadac3d22f2e7054d42865a3059": "\u062b", // ث (final): ثلاث
  "76d31deb303692a543b0e4c5f276ca09e06f979e51a8422e08a8afbadf76fd5b": "\u0635", // ص (final): النصّ
  "bdd482352b8ed11daca747607662a34a9b3a41409d48283ed0ceb5182da7f346": "\u0635", // ص (medial): النصَّين
  "a7fe4f7327226c01bb3cbe2f135f0bf0a53d56fc799f8f95e446f95772515dc1": "\u0638", // ظ (medial): نظرك
  // Fathatan drawn over lam-alef (font "AllAndNone", ToUnicode "ا"): read only
  // where it is placed like a mark. Confirmed by the owner on 2026-12-20, in
  // 8680_s25_qp_22 Q3, Q4 and Q4(d): جُملًا, دليلًا.
  "547045af9a500062958c1ad7a779a4a33f3454699411d840b229a2fa3192dbc3": "\u064b", // ً
  // Page drawings (glyph-identity.js pathFingerprint): text an equation
  // object left as filled outlines. Standard enthalpy symbol, "ΔH⦵c", drawn as
  // Δ, H, the plimsoll ring (its bar is a separate, unread rectangle) and c.
  // Rendered and confirmed in Cambridge 8780_w11_qp_1 Q14 (stem and table).
  "path:07df162994b6a056fdc4f1fabad1b88e5f374f6135ea0eff19b491bdf69bb833": "\u0394",
  "path:c7b48f3294a872a6c9e109f73e8ad4e360e4f129fccaee8266bebf415ff96632": "H",
  "path:a3ce531ea6c0ea08ddf050227bfe2e624f877b9930ada9e470e9dc6544cd667a": "\u29b5",
  "path:bd62348c248913fb35240f8c8a1aa2961951190e3cbce459e7ce5b33e2d37a2f": "c",
  // Pseudocode assignment arrows drawn as filled outlines in the gap of a
  // Courier line ("Count ← 1"): the flowchart's and the pseudocode's shapes.
  // Rendered and confirmed in Cambridge 0478_s24_qp_21 Q6 (flowchart) and the
  // pseudocode on its page 4 ("Total ← 0").
  "path:8abe95e1e0593695326456efb27617d38e01c10199bb75ebe0c2a6e0a2c5ac9b": "\u2190",
  "path:f7524f89e470b23e01939e594259bb5f9d494fd6d7944b5ae962e9fba7caff52": "\u2190",
  // A reaction arrow drawn as one filled outline (shaft and curved head) in a
  // nuclear equation. Rendered and confirmed in Cambridge 0654_m25_qp_22 Q39
  // (page 14).
  "path:42b5d369c04f46a11d15a4bb72b2067b705ff7ff740ba55f453ae1460b42d6c9": "\u2192",
});
