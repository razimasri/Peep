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
  // MathType's MT Extra and MathC (TrueType subsets whose ToUnicode gives
  // private-use codes; unicode-defaults.js maps the MT Extra codes by name).
  // Rendered and compared by Claude on 2026-12-23; awaiting the owner's
  // confirmation. PDF pages are 1-based.
  "459fad15a4bf5c645a9c96558a38717cf239dfd42a180cc0a138bb3a9ae8c481": "\u21cc", // ⇌ MT-Extra U+F083: IB Chemistry HL Paper 1A TZ1 May 2025 Q29, PDF p16 (also Paper 2 TZ1 May 2025, HL Papers 1 and 2 Nov 2024, HL Paper 1 TZ1 Nov 2023)
  "9575f0378e70b46a261e5324180e38dc0c142d4152e3f7f3b4d13633e68b09fa": "\u21cc", // ⇌ MTExtraTiger U+F083: IB Chemistry HL Paper 1 May 2024, PDF p13
  "ca2c965bc65bb476a752433a25a65fd4e7b722a8148deb25ff9c99921166c55c": "\u00b0", // ° (raised ring) MT-Extra U+F06F: IB Physics HL Paper 1 TZ2 May 2012 Q6, PDF p4
  "d56ad132a2c6d215933c8ec6d6f95ea42d17cb6dd5a06397009e0cb9a8358efc": "\u2299", // ⊙ (L⊙) MT-Extra U+F065: IB Physics HL Paper 2 TZ1 May 2025 Q8(e), PDF p20
  "7a151e5e6670df8d23b5d81c5322b49645bc2708621bc5a123277e93ff26ee93": "\u2192", // → MathC U+F064: IB Physics HL Paper 1 Nov 2012 Q10, PDF p6
  "95aaf911a81d093faad5fb6c4c5b610a9ee6bd1053da4b7c61f0d14bfc51001e": "\u21bf", // ↿ (spin up) MathC U+F096: IB Chemistry HL Paper 1 May 2024 Q9, PDF p6
  "ffcdf2cfe6622b7ba8e648f997f6fbff20412370ff715e7fe50044304803d2d2": "\u21c2", // ⇂ (spin down) MathC U+F094: IB Chemistry HL Paper 1 May 2024 Q9, PDF p6
  // MathMagic maths fonts (MMGreekItalic, MMRelation, MMVariable, ...): their
  // codes print as Latin letters ("i" for θ, "/" for ∑, "G" for ⩽). Each shape
  // below was found under one (font, code) only, in a census of 9231 papers
  // with named fonts (2019-2024), and reads as unicode-defaults.js maps that
  // pair; most recur in the distributor's merged "AllAndNone" font (w24, s25),
  // which keeps no font names. Font versions differ (s20 and s24 shapes), so a
  // symbol may have two entries. Rendered and compared by Claude on
  // 2026-12-22, at the paper and page given; awaiting the owner's confirmation.
  "f875b53ae46677eb65af62610731cb05fec1b96f6fffa029719815118ce51ad0": "\u03b1", // α MMGreekItalic "a": 9231_s20_qp_13 p2
  "3e5e3fd22d6a83f9a7c74795a9facd204b34142a6a19c7b144ce4f4f1a385d19": "\u03b1", // α MMGreekItalic "a": 9231_s24_qp_13 p4 (AllAndNone: 9231_w24_qp_13)
  "25178fc33be0ef9b8aa4d8818c1f1d677e5bb012300907101451afc889fecc40": "\u03b2", // β MMGreekItalic "b": 9231_s20_qp_13 p2
  "36137f2c47e9be6d0b19684ce0620d4892f48983ed4fb67c252f27ca10bfea76": "\u03b2", // β MMGreekItalic "b": 9231_s24_qp_13 p4 (AllAndNone: 9231_w24_qp_13)
  "bf195381c209d2227eff6842975c6d17c99366fe93cd36fe62b93409e07a86f9": "\u03b3", // γ MMGreekItalic "c": 9231_s20_qp_13 p2
  "904f0c7e20860058814c8d53108ba4b52477ec457081c34f388e847062faf430": "\u03b3", // γ MMGreekItalic "c": 9231_s24_qp_13 p4 (AllAndNone: 9231_w24_qp_13)
  "4da159292bff9e4d3fa7358691c06fa947d0db8a32f9cda497a12533aaf2b081": "\u03b4", // δ MMGreekItalic "d": 9231_w23_qp_11 p5
  "b361ca0a5a88ebc53d2fe739e1c9abaf6727948e5fa0640dfa42f854518caf5e": "\u03b4", // δ AllAndNone "d": 9231_w24_qp_13 p6
  "baffee944d3397f09657499e075d7d040575ec9c0489bbe4394d53e4f8cca927": "\u03b8", // θ MMGreekItalic "i": 9231_s20_qp_13 p8
  "198215e5a64b0e74b29eeb6ccdde83fadac29f2e3d0f9d44392035b1f1946d69": "\u03b8", // θ MMGreekItalic "i": 9231_s24_qp_23 p12 (AllAndNone: 9231_w24_qp_13)
  "95575b2c975fb18a9298f20efb9a570dcf9d5442f6254caaff447814e8bd25eb": "\u03bb", // λ MMGreekItalic "m": 9231_s20_qp_13 p14
  "b979675066052832df813d8ef811a06d78292acc642c6d06b2e1aceba586cf61": "\u03bb", // λ MMGreekItalic "m": 9231_s24_qp_23 p16 (AllAndNone: 9231_w24_qp_13)
  "58f2ec65d41ea195100ffc7a17abb49b40344bbb5058d6fcb89b6aa5ef74d85f": "\u03bc", // μ MMGreekItalic "n": 9231_s20_qp_13 p14
  "6460837aa9c66350e98eeb438b11eefe196fdeaccc2812a42ed1b168568473b2": "\u03bc", // μ MMGreekItalic "n": 9231_s24_qp_13 p10 (AllAndNone: 9231_w24_qp_13)
  "5cd7806d82d1e77bd372e7a249b13b02549061857b8ace94fedec7aedee84abc": "\u03a0", // Π MMGreekItalic "P": 9231_s20_qp_13 p14
  "03f0dfcd38c1268a684f80f7f5cd6e5978beeb3a821cea68170bc6bdc6a59641": "\u03a0", // Π MMGreekItalic "P": 9231_s24_qp_23 p16 (AllAndNone: 9231_w24_qp_13)
  "c9966651258cd9f77d9d75918a555d71c5422ffeacb56c83bb3e5bcaae5c6004": "\u03c6", // φ MMGreekItalic "z": 9231_s24_qp_23 p11 (AllAndNone: 9231_w24_qp_12)
  "b348b4c742c6cbe4a8a92218e5ddaa1cff02bd95bedcbb9b42ee281bda6d6826": "\u03c9", // ω MMGreekItalic "~": 9231_s22_qp_32 p8 (rendered and compared by Claude on 2026-12-24; awaiting the owner's confirmation)
  "965c542d41d011048213d5bac8ca765248e7fb6620d240332342eec70d3652bb": "\u03c0", // π MMGreek "r": 9231_s20_qp_13 p8
  "1457c851e7f3db921943551dd1888b3b35113ad2467e2b3c11cbbe71a69609e7": "\u03c0", // π MMGreek "r": 9231_s24_qp_13 p14 (AllAndNone: 9231_w24_qp_13)
  "4ded2d4174b2a972dd3535316ea3f8a5b0f71f7b9d648b732b062f4648a94de4": "\u2248", // ≈ MMRelation ".": 9231_s24_qp_23 p11
  // λ (a third version), a prime and a ratio colon in the merged font.
  // Rendered and compared by Claude on 2026-12-23; awaiting the owner's
  // confirmation. PDF pages are 1-based.
  "6bb3c9fda9801ee9ccb9b6daa3888acd05e2609b6e2129a6f7b1dd6ff45a70ed": "\u03bb", // λ AllAndNone "m": Cambridge 0606 s25 Paper 12 Q11, PDF pp14-15
  // ∩ in the merged font of a 2024 paper, printed as "+" (Cambridge 0580 w24
  // Paper 23 Q21(b), PDF p10: n(A ∩ B ∩ C)). Rendered and compared by Claude
  // on 2026-12-24; awaiting the owner's confirmation.
  "e679db942e41475d12498b80cdf0b6f508e6e28c5a1d3db5aae986e937df1e4c": "\u2229", // ∩ AllAndNone "+": awaiting the owner's confirmation
  // σ in the merged font, printed as "v" beside the body's own v (Cambridge
  // 9709 m25 Paper 52 Q5, PDF p11: "standard deviation σ kg", "Find the value
  // of σ."). Rendered and compared by Claude on 2026-12-24; awaiting the
  // owner's confirmation.
  "1210187312951e548d9139c96c3d457a8572215c0d2f701eaff542c17e795df6": "\u03c3", // σ AllAndNone "v": awaiting the owner's confirmation
  "15426e90192159a59d53a825ed4cd4ee38f479e40247eff575620d489c44a393": "\u2032", // ′ (p′(−1)) AllAndNone "l": Cambridge 0606 s25 Paper 12, PDF p7
  "2ed1dcf748303fab2251d664691fef5448e56bc7b737be74fe31413443a2f81d": ":", // ratio colon (AP : PB) AllAndNone "|": Cambridge 0580 s25 Paper 22, PDF p7
  // MathMagic's later fonts (MMaGreek, MMEtc, MMVariableA in 0606/0607/0580/0625
  // papers, 2016-2023) print Greek letters, the prime and tall parentheses as
  // Latin codes ("m" for λ, "r" for π, "l" for ′, "c"/"m" for ( and )). Rendered
  // and compared by Claude on 2026-12-23, at the paper and page given; awaiting
  // the owner's confirmation. PDF pages are 1-based.
  "f65d75cf07ac78fb1e13338a783ba4696f2bdbdd243b300718648812522733af": "\u03b1", // α MMaGreek-Italic "a": Cambridge 0606 w17 Paper 23, PDF p10
  "41f603d141740d392ac4f978eaca311089be5081d9d602016b1e7247ca0280dc": "\u03b8", // θ MMaGreek-Italic "i": Cambridge 0606 s18 Paper 11, PDF p11 (0625 s17 Paper 63, PDF p10)
  "92ef652bd80ff31529677f3e45071a8a24404093339384fc8d218f259b2cd2e4": "\u03bb", // λ MMaGreek-Italic "m": Cambridge 0606 w17 Paper 23 Q5, PDF p6
  "91eee596989fefe3a504c27fbb50a5ab4203642ecf3fcc5e383e96c1eb09798d": "\u03bb", // λ MMaGreek-Regular "m": Cambridge 0606 w17 Paper 23 Q5(i), PDF p6
  "487dfbb0fc693d5b1006eaed9c8809b5c12031665f2e3f2cae2fb26ee25e4e69": "\u03bc", // μ MMaGreek-Italic "n": Cambridge 0606 w17 Paper 23 Q5(ii), PDF p6
  "f35163dc62147feaa5bb1bcec2db184b18c6c60faf486e2bc6bee6b3635363f6": "\u03c0", // π MMaGreek-Italic "r": Cambridge 0606 w17 Paper 23 Q7(ii), PDF p9
  "c32d5fceab082d405a59fa2aad09c5e103e211b8b6f2cd1a0ac0b24cdcdbb6ed": "\u03c0", // π MMaGreek-Regular "r": Cambridge 0606 s18 Paper 11 Q4(i), PDF p6 (0607 w23 Paper 41, PDF p2)
  "62d8b1304fec83b19e2652dee1036409d70a181c94911786e0d2c0a194c0a2d8": "\u2032", // ′ MMEtc "l": Cambridge 0606 s22 Paper 11 Q3(c), PDF p5 (0580 s21 Paper 41, PDF p8)
  "2ed5b53bbd09b8a4c17a8ea353ae5a765394f0f2915240e9647fe922fffccd2b": "\u0028", // ( MMVariableA "c": Cambridge 0606 w17 Paper 23 Q9(i), PDF p12
  "e3a61a58540ab9b4b71d903e1ef475c99df6531bb23dfe893966079da37b90dc": "\u0029", // ) MMVariableA "m": Cambridge 0606 w17 Paper 23 Q9(i), PDF p12
  // MMVariable's tall bracket and brace pieces, stacked one per line
  // (page-text.js stackedBrackets joins a whole stack into one bracket).
  "d6ddda7cf0fd7d4ed899b08e0a0d32e03ca6967da6ca66cee3edeac5d79aae9a": "\u239b", // ⎛ MMVariable "J": Cambridge 0606 s18 Paper 11 Q4(i), PDF p6 (0606 w17 Paper 23 Q9, PDF p13)
  "07081029bc118e60f2855b15f0a9d3ab221e33e21ee189c96207ea54e5a0f0e8": "\u239c", // ⎜ MMVariable "K": Cambridge 0606 s18 Paper 11 Q4(i), PDF p6
  "50006dd066baf4eb1dbdc4c552c1c1403197ab652e48aa2f456df3f9b8e6192e": "\u239d", // ⎝ MMVariable "L": Cambridge 0606 s18 Paper 11 Q4(i), PDF p6
  "0ada5c4cfdeba2c8582ea6d8c8dffd66c9934c007d5f1be5725c85a73e0a5e0b": "\u239e", // ⎞ MMVariable "N": Cambridge 0606 s18 Paper 11 Q4(i), PDF p6
  "57ee6ed7c3ea83843afd9c14b5f2b95ad897467085002df31c410cd0279362a2": "\u239f", // ⎟ MMVariable "O": Cambridge 0606 s18 Paper 11 Q4(i), PDF p6
  "3232d3dec3bb3c3ba6b11dc86f279ea89e8f8e93612bf6288c7fecc0ae195281": "\u23a0", // ⎠ MMVariable "P": Cambridge 0606 s18 Paper 11 Q4(i), PDF p6
  "e9dc1f42d3607253bc7166e660f6b748062d9a7a2b3e2d896b6ca94be0cb7ada": "\u23a7", // ⎧ MMVariable "Z": Cambridge 9231 w21 Paper 43, PDF p4
  "bd0a75cec2cf22a19d18435a87a40a519bff3f815947029200c1643f00cafc9f": "\u23a8", // ⎨ MMVariable "[": Cambridge 9231 w21 Paper 43, PDF p4
  "7651f62f1c2fd9a330bf200a04477651e9fa5006eef1550c322142fd4e24e666": "\u23a9", // ⎩ MMVariable "\": Cambridge 9231 w21 Paper 43, PDF p4
  "f7e5837fe0031dba1e4a9e6fc9f39740e0f8f059ee133ebeef38a20af144a42d": "\u23aa", // ⎪ MMVariable "]": Cambridge 9231 w21 Paper 43, PDF p4
  // The same brace pieces in the merged AllAndNone font of a 2025 paper
  // (gids 227-230). Rendered and compared by Claude on 2026-12-24; awaiting
  // the owner's confirmation.
  "8c8febc1f36a71ee991da8d472f593c228606184a7889d46501af85da3f378bb": "\u23a7", // ⎧ AllAndNone "Z": Cambridge 9231 w25 Paper 43 Q5, PDF p6
  "baf9831d5553993090c182e0186bfc0f5826b39968b7a05355b504c3594be74b": "\u23a8", // ⎨ AllAndNone "[": Cambridge 9231 w25 Paper 43 Q5, PDF p6
  "a5fb42b0c2f24f9263422b4b20b3c309c43eb09e668fb4b86e4eb3d1e99c8a7e": "\u23a9", // ⎩ AllAndNone "\\": Cambridge 9231 w25 Paper 43 Q5, PDF p6
  "3280f71fe7bc29652b6f5d3a192cd8c556ebb996bc68a345120b63f4a2d691cf": "\u23aa", // ⎪ AllAndNone "]": Cambridge 9231 w25 Paper 43 Q5, PDF p6
  // A whole tall brace as one glyph of the merged AllAndNone font of a 2024
  // paper (gid 234, printed "*", drawn taller than wide over two rows of
  // cases). Rendered and compared by Claude on 2026-12-24; awaiting the
  // owner's confirmation.
  "d63f4cedc4df99e165aad472a18cd707b9e81320d96d7e8622841a0b77d3e33b": "{", // { AllAndNone "*": Cambridge 9709 w24 Paper 63 Q4, PDF p6
  // More MathMagic symbols printed as Latin codes (MMBinary, MMRelation,
  // MMExtra, MMEtc, MMaFermat, MMaRelation, MMaVariable). Rendered and
  // compared by Claude on 2026-12-23; awaiting the owner's confirmation.
  "7df561ae3f82a9c9303f987c48fe36bd85ee43b9488c4303c0f8957aee5f6b6c": "\u00b1", // ± MMBinary "!": Cambridge 0606 s18 Paper 11 formulae, PDF p2 (0606 s22 P11, w23 P22, 0607 w23 P41)
  "201d8bf33530f2f3ceddb13b4d90b9e387277448f98e526e0d17fbad1c2b5de2": "\u00b1", // ± MMBinary "!": Cambridge 0607 s24 Paper 42 formulae, PDF p2
  "43659881cbca1f86453184b557c6000c62e30bce9acdf6477d3df9e537f5cbc3": "\u222a", // ∪ MMBinary ",": Cambridge 0580 s21 Paper 41, PDF p8 (P′ ∪ Q)
  "4f204de38c9669b700844c11e8fc093a78a9a51f675d02741a2d8737ac600e15": "\u2208", // ∈ MMRelation "!": Cambridge 0606 s22 Paper 11, PDF p5 (x ∈ ℝ)
  "baa59b3a4fb93e998e1eee8f0f5dbce3bca0e31232cfd74fa77330d7cfa61030": "\u211d", // ℝ MMaFermat-Regular "R": Cambridge 0606 s22 Paper 11, PDF p5
  "ccb4cb15ede021c531438aade585f1d305774c09d40b00aab8c94f35ecdb904b": "\u0394", // Δ MMExtra "T": Cambridge 0606 s22 Paper 11 formulae, PDF p2 (0606 w23 P22)
  "db0ca3578b179f5ad032a9fa171db66108a767c55d7e265c2801f00459d7412e": "\u2a7e", // ⩾ MMaRelation-Regular "H": Cambridge 9231 w21 Paper 43, PDF p6
  "ab0aeb492a87ae29ff6c8afec924dfdf9d3ebc797858a01b399b74a2f282747c": "\u2211", // ∑ MMaVariable-Regular "!": Cambridge 9700 m22 Paper 42, PDF p14 (χ² = ∑ …)
  "1fca677a87cc7c23bc1d6408e4edec1d2d7e246bc7cd32bcab4613c9a87dfc5e": "\u0307", // recurring-decimal dot (combining dot above) MMEtc "o": Cambridge 0580 s16 Paper 22, PDF p4 (0.36̇)
  "cb497aa41732588ff2e3d8f780210aaee4c200e1e86ff9c3161b67a6ff4c034f": "\u2a7d", // ⩽ MMRelation "G": 9231_s20_qp_13 p8
  "615d46148864976e8c95868e824326b36a55b8cdc382c9588aa3797b9e9b965d": "\u2a7d", // ⩽ MMRelation "G": 9231_s24_qp_23 p8 (AllAndNone: 9231_w24_qp_13)
  // Rendered and compared by Claude on 2026-12-24; awaiting the owner's confirmation.
  "7142821f1a76c646f0c2a6bf140291901b9051e0a324d1680566add81a9b2fb2": "\u2a7d", // ⩽ AllAndNone "G" (gid 282): 0580_w25_qp_23 Q17(a), PDF p11
  "c34d00c46f07df39fc5fb140b4f71bd5255a56c3f05d7a97e72211346b46677a": "\u2a7e", // ⩾ MMRelation "H": 9231_s20_qp_13 p3
  "c3968af3aaa68174a50b6482207a91617782e44c38bbba2f6a82579c27dfeff6": "\u2260", // ≠ MMNegate "!": 9231_w23_qp_12 p5
  "b2ffd1f9f4300b525d9cb300ea03b3f00d0ecdeaf1d824b17df1e5a0aaf70ce1": "\u2260", // ≠ MMNegate "!": 9231_s24_qp_23 p12 (AllAndNone: 9231_w24_qp_13)
  "00cfde5a87f84b133f89f29cdc84d0f22676ffb889b8c0a817e6f4d680fea688": "\u00d7", // × MMBinary "#": 9231_s23_qp_11 p3
  "b6ca4ef1c04e70d56c1f74f6db83ccd31ec764eb5348d1ad6f2ffc4c89ca9e3e": "\u2192", // → MMArrow "\"": 9231_s24_qp_13 p9 (AllAndNone: 9231_w24_qp_22)
  "22d52e68592a333da46adbd71c7817747b444f0060685d8c2baae2365d3fb5e2": "\u2192", // → MMArrow "\"": 9231_s24_qp_21 p9
  "2cf23907d36de2f8fb2c6c1893cd69c1a620c5e511acba65cebc3bfaaebce81a": "\u003c", // < MMExtra "1": 9231_s20_qp_13 p13
  "d913db60ea69c738fbc1825891cea2deba28c30092b1585bdf957f839f716497": "\u003c", // < MMExtra "1": 9231_s24_qp_23 p4 (AllAndNone: 9231_s25_qp_12)
  "71cd0095d951f0b1a9c717ff0bbb9f19e1d110f0b44fb741a91467a8ad339dda": "\u003e", // > MMExtra "2": 9231_w21_qp_11 p5
  "cf386b621628ef2a7499af999331d8e0c69fce862d48d30cf5753a384b11c6b3": "\u003e", // > MMExtra "2": 9231_s24_qp_23 p8 (AllAndNone: 9231_s25_qp_24)
  "9b14c179616c3f1ab0e879ed6988fb054ea34b00b0785592c2485fcf9ed22d5b": "\u2211", // ∑ MMVariable "/": 9231_s20_qp_13 p5
  "8ac410b3b9d2fb258bbf6159151648a27a0d01400ba98d5848e9f39a5b4d528c": "\u2211", // ∑ MMVariable "/": 9231_s24_qp_23 p8 (AllAndNone: 9231_w24_qp_13)
  "c1db83b4169fe473ff5e00ea73c21f1be9efc2bb515a60759d17ac916e56abd6": "\u222b", // ∫ MMVariable "y": 9231_s20_qp_13 p9
  "446480f67a92ccbc26dcdd137976600a57118827cf6477bb1166d24767bb53eb": "\u222b", // ∫ MMVariable "y": 9231_s24_qp_23 p3 (AllAndNone: 9231_s25_qp_24)
  "4dd49b28b9f7bb392cbc08699c2eb0f5441a39915c5e4c2e2fe0605af5bbcd79": "\u221e", // ∞ MMEtc "3": 9231_s20_qp_13 p5
  "58fbf2832ce70424e19a6a04afdf9f5f0eb5c82ec717be454170e575f91b79d2": "\u221e", // ∞ MMEtc "3": 9231_s24_qp_23 p9 (AllAndNone: 9231_w24_qp_13)
  "de4c3d452c4ced686ae425f9eadb18974b5f68ec5f81107916019cd08494e9ad": "\u2026", // … MMEtc "f": 9231_s20_qp_13 p3
  "72ddcd96b01772b6ced32f8e27899f6d5610ed7dad59ba2a45c8ace154da4525": "\u007b", // { MMVariableA "*": 9231_s24_qp_41 p12
  "fdb2fbb315e334bc0db1d0c7b22a4e936a794f08298906e54bad325429f818a3": "\u0028", // ( MMVariableA "`": 9231_s20_qp_13 p4 (AllAndNone: 9231_w24_qp_13)
  "473bb108b7c295ea7e026506f1d76f17e2e2c408d916029dfbd40f4b88926484": "\u0028", // ( MMVariableA "b": 9231_w21_qp_11 p5 (AllAndNone: 9231_s25_qp_12)
  "25c461105c14c6ce2616b12f863803c86b2e14845089802dc245b0d579fbfd9b": "\u0028", // ( MMVariableA "e": 9231_s20_qp_13 p6
  "7e35c9d47388f013e2311a1a04c90918ad1afec3ba532193a3ba584dcc619e48": "\u0028", // ( MMVariableA "e": 9231_s24_qp_23 p14 (AllAndNone: 9231_w24_qp_13)
  "176cb74f148af05c6969f89a45df5439c569e4a8f0de9435717a2c51fdf816ec": "\u0028", // ( MMVariableA "f": 9231_s20_qp_13 p6
  "c66d091962ddb994adcffc9562e166be6e376388faf81746a992d5208cf1ecea": "\u0028", // ( MMVariableA "f": 9231_s24_qp_23 p16 (AllAndNone: 9231_s25_qp_24)
  "71ff15bd9ed9deb26327702815f82fcc88948615d18e9984f15c6494077ef8d3": "\u0029", // ) MMVariableA "j": 9231_s20_qp_13 p4 (AllAndNone: 9231_w24_qp_13)
  "ede7799bee145e678f8bb720bce383e94816d26df255813760883315de7d6424": "\u0029", // ) MMVariableA "l": 9231_w21_qp_11 p5 (AllAndNone: 9231_s25_qp_12)
  "61db9c336ec27b9ccc66c34e5046df4f7d1565484b3ba6ab061f49a3212d5967": "\u0029", // ) MMVariableA "o": 9231_s20_qp_13 p6
  "f4bf1c2ebaa3a8d7df21936ab59edf9190282c18df00f72335b82b3c695d3ea1": "\u0029", // ) MMVariableA "o": 9231_s24_qp_23 p14 (AllAndNone: 9231_w24_qp_13)
  "b460578edd7bb71881d6bbfe120a36a13d90eb4fc3833baba5017cec148fd2a3": "\u0029", // ) MMVariableA "p": 9231_s20_qp_13 p6
  "13a58737c2a8f8adb1f51eebbf720d8d65ba6a24b9e52367785971deda4911c2": "\u0029", // ) MMVariableA "p": 9231_s24_qp_23 p16 (AllAndNone: 9231_s25_qp_24)
  "cd23fa4365bf8f7519c4fb23920fe00b312bfc21acc49670ef60d04970ef9fd7": "\u2a7e", // ⩾ AllAndNone "H": 9231_s25_qp_24 p14
  // MathMagic symbols merged into AllAndNone with their Latin codes
  // (Cambridge 2024-2025). Rendered and compared by Claude on 2026-12-23;
  // awaiting the owner's confirmation.
  "2443992ef95be6704f2e43ce24f8eb8ac335090bf16b10ad9f67674f487d7a08": "\u00d7", // × AllAndNone "#": 0580_s25_qp_22 p8, 0580_w24_qp_32 p5
  "fb30d9da21a300df68e73194d8674c29bf65a785e5eeea77d33470b2f18663ec": "\u00f7", // ÷ AllAndNone "'": 0580_w24_qp_32 p5
  "5372cc840ef421966cad09b6e33c177e463980d021c0b53dca707aea833e8a8f": "\u2261", // ≡ AllAndNone "/": 9709_s25_qp_12 p8
  "91adcc1be3087fb3af52d1eb10d90611f75dbb5b0b4554981192d8fb10deadea": "\u221d", // ∝ AllAndNone "\": 0580_s25_qp_22 p16
  "d117ccd10631ecd1515f739169bced8718ff8dd1e194472577f3850785175be3": "\u2130", // ℰ (universal set) AllAndNone "%": 0580_w24_qp_32 p14
  "5e053bf9860018e3e0a4830ce40f6fd2a00a0b9de64fc09cdf00982c9a8daf9f": "\u0307", // recurring-decimal dot (combining dot above) AllAndNone "o": 0580_s25_qp_22 p12 (0.25̇)
  // Tall round brackets around a fraction that carry no readable text: a
  // merged AllAndNone font's ("_" and "i") and MathematicalPi-Three's
  // (private-use U+E031, U+E032). PDF pages are 1-based. Rendered and
  // compared by Claude on 2026-12-25; awaiting the owner's confirmation.
  "e42686708bb104fd3b4638e93cd82931f22bf46c30e6c41d3b80b16bf8c2b3bd": "\u0028", // ( AllAndNone "_": 9702_s25_qp_38 Q1(e), PDF p6 (g = (π/a)²)
  "f540be7b440064d6902231ee21dcc57f80957b48201d8b39f8a5363e8e084947": "\u0029", // ) AllAndNone "i": 9702_s25_qp_38 Q1(e), PDF p6
  "3b93a8b8478d5a7d5fe65f4fb2b7255467e6193b310d3687c63de8133a1b666a": "\u0028", // ( MathematicalPi-Three U+E031: 9702_m19_qp_42 Q3(b), PDF p8 (a = −(Aρg/M)x)
  "0b4f6a326f6f1cbcbf945fee81b7de2af985c698d4e6fed4ef0e31464ce57d7c": "\u0029", // ) MathematicalPi-Three U+E032: 9702_m19_qp_42 Q3(b), PDF p8
  // MathMagic set signs, the degree ring, ÷ and the mapping signs printed as
  // Latin codes ("+" and "k" for ∩, "c" for °, "'" for ÷, "|" for the colon of
  // f : x ↦ ..., "7" for ↦, "d" for ∈), the ellipsis merged into AllAndNone as
  // "f", and MathematicalPi-Two's universal-set ℰ, which carries no text.
  // PDF pages are 1-based. Rendered and compared by Claude on 2026-12-23;
  // awaiting the owner's confirmation.
  "600821172309d8fa6642cb8fcaf461a24e2d85ca385217df435786e83edf4db4": "\u2229", // ∩ MMBinary "+": Cambridge 0607 w19 Paper 32 Q9(b), (d), PDF p12 (n(B ∩ C), C′ ∩ B); awaiting the owner's confirmation
  "b76a3b0c77cae7c1022c95b4e5e12a34052431ba1d899f1beb860ec0927581f4": "\u2229", // ∩ MMBinary "k": Cambridge 0580 m23 Paper 22 Q3, PDF p2 (A ∩ B); awaiting the owner's confirmation
  "7c8b2ca5934460801d5f7a16da1626aed18975ff44ede04a17d2190fa4248c05": "\u00b0", // ° MMEtc "c": Cambridge 0606 s19 Paper 13 Q7, PDF p8 (angle ABC = 90°; also Q6, PDF p7); awaiting the owner's confirmation
  "d3894310b82c75e4efcac0d185ea3e71cd1fb088c7fd0699b297c7e15c6035eb": "\u00f7", // ÷ MMBinary "'": Cambridge 0607 m24 Paper 62 Q1, PDF p3 (0580 m23 Paper 22, PDF p3); awaiting the owner's confirmation
  "98f93ca9bf97fcfb9073a58f2e2739eeccbf47aaa6ca0cd89426a34b1b25a694": "\u2026", // … AllAndNone "f": 9231_s25_qp_13 Q4, PDF pp8-9 ((r+2)…(r+9)); awaiting the owner's confirmation
  "046c72f1adf3d8b9018d6b5ba254ec968a41d828d5f97df63c074385de07d3c1": ":", // mapping colon (f : x ↦ e^3x) MMBinary "|": Cambridge 0606 s19 Paper 13 Q8, PDF p10; awaiting the owner's confirmation
  "95767bbef8770834943cd7ef5513d07f512d50dcf0d77c08ff00249fcb822e1a": "\u21a6", // ↦ MMArrow "7": Cambridge 0606 s19 Paper 13 Q8, PDF p10; awaiting the owner's confirmation
  "8641bb0f4747d2edcad80e93bb104e704a99ad9426ab684dee2f2ae2b34fe252": "\u2208", // ∈ MMBinary "d": Cambridge 0606 s19 Paper 13 Q8, PDF p10 (x ∈ ℝ); awaiting the owner's confirmation
  "28009f89afed216235bfe3ba2d10d99b210be538431a4e101657fd7af6a2e01b": "\u2130", // ℰ (universal set) MathematicalPi-Two, no text: Cambridge 0580 m23 Paper 22 Q3, PDF p2; awaiting the owner's confirmation
  // Word's converted TrueType subset of an equation ("TT2B54Co00", WinAnsi, no
  // ToUnicode) whose code "R" draws the equals sign. PDF pages are 1-based.
  // Rendered and compared by Claude on 2026-12-25; awaiting the owner's
  // confirmation.
  "3eb4b5c27eea4feb0dc2ea5ca4a157ec939f051c1ab30581f0d061e325cd16b3": "=", // = TT…o00 "R": Cambridge 0654 s14 MS Paper 23 1(d)(iii), PDF p2 (resistance = voltage/current), 5(c), PDF p4; shape confirmed by the owner 2026-12-26
  // Audit of every glyph read from an untrusted font in 317 papers (2019+
  // maths, physics and chemistry, and the night corpus): the outlines below
  // had no reviewed entry and were read by their codes ("c" and "\u00e1" for
  // \u2248, "m" for \u2033 and \u03bb, "r" for \u03c0, "J" to "P" for the pieces of a
  // tall bracket). Each was rendered in context and identified by its shape
  // by Claude on 2026-12-24, at the paper and PDF page (1-based) given.
  "e2767204388e38d8b55065a0d048020111f160291c24dddc6731af6b24ee3439": "\u03b1", // α MMGreek "a": 9231_s23_qp_32 PDF p3; awaiting the owner's confirmation
  "1435d830f99d8a9772aef072bc54653ec487b733c7b32601908a2beaaedcfc36": "\u2248", // ≈ AllAndNone "c": 9702_w24_qp_42 PDF p3; awaiting the owner's confirmation
  "24a8fe4dffe4be346fbf90b57f3138b123f5674fc55316771ccf65f5fc6972b8": "\u2248", // ≈ AllAndNone "c": 9231_w25_qp_24 PDF p9; awaiting the owner's confirmation
  "8c96b5576f439983ddecfb933c6656d7574698491157e3a38308a0ee9f8384d0": "\u0394", // Δ MMGreek "D": 9702_s23_qp_42 PDF p3; awaiting the owner's confirmation
  "fc1e4c42ad466c5a49a7f8f05801864a09916e64d88d60ce7a735c0fc1cea646": "\u0394", // Δ AllAndNone "D": 9702_w24_qp_42 PDF p3; awaiting the owner's confirmation
  "a40c62359b1efcb9d2e81832c60e3cde8d1ae2cd816afb329ef4034abd88d80a": "\u03b4", // δ MMGreek "d": 9701_m24_qp_42 PDF p25; awaiting the owner's confirmation
  "62754532ef8e91642e4fcbc1e40dd84ff840e8e812ddbb3f8b4fc282f65610db": "\u03b5", // ε MMGreekItalic "f": 9702_s23_qp_42 PDF p2; awaiting the owner's confirmation
  "3cfbf5f36516b917ddb739781a305d16167545099222c54b964a5bd38e51e5dd": "\u03b5", // ε AllAndNone "f": 9702_w24_qp_42 PDF p2; awaiting the owner's confirmation
  "a077de9d697a646fa0ccd16d9f6c7db682d1a5580e0f13de3e2b129c89588f10": "\u239b", // ⎛ AllAndNone "J": 0606_s25_qp_12 PDF p2; awaiting the owner's confirmation
  "c76b929e0ed4defa3fbbbc745ef24b8205bfcc1b5a9c7d2d858eaf46f8c8b467": "\u239c", // ⎜ AllAndNone "K": 0606_s25_qp_12 PDF p2; awaiting the owner's confirmation
  "031fcdd2dd4dd6ebc8b06b3f4642f1fbc34c0459e8a24093b264e9840409863b": "\u239d", // ⎝ AllAndNone "L": 0606_s25_qp_12 PDF p2; awaiting the owner's confirmation
  "ec9c5de905520a6808d4101c07045d17cd49c5fc82d0fd7710ffeedece45bc71": "\u239e", // ⎞ AllAndNone "N": 0606_s25_qp_12 PDF p2; awaiting the owner's confirmation
  "d52ccefa844b857b0ca8385536d480a33a2edf0aeb353336bd1105e139f5fcc4": "\u239f", // ⎟ AllAndNone "O": 0606_s25_qp_12 PDF p2; awaiting the owner's confirmation
  "9f894babe6769a87c33b912d8d153125b0dd9d61cc28ffa9f948b8cf87eacc50": "\u23a0", // ⎠ AllAndNone "P": 0606_s25_qp_12 PDF p2; awaiting the owner's confirmation
  "cacb3500fefc41e3bf45cb57e3e7b8d48ddf5c1550f336866efa3402ea5838c1": "\u222a", // ∪ MMBinary "j": 0580_s19_qp_22 PDF p9; awaiting the owner's confirmation
  "09db1ee46746ebdcf1b515f43a4145f3d3983a399386e7b8862cbbe34dead504": "\u2033", // ″ MMEtc "m": 0606_s22_qp_13 PDF p8; awaiting the owner's confirmation
  "553aba8526300f85b58e9f251bfdaa8a58ec51b3359cca4a803daf2e9a398d8b": "\u03bb", // λ MMGreek "m": 0606_m22_qp_22 PDF p12; awaiting the owner's confirmation
  "79af227db778437406e25cec05be0f277b1544a2251564f0e13631922f3c38db": "\u0307", // recurring-decimal dot (combining dot above) MMEtcBold "o": 0580_w22_qp_23 PDF p6; awaiting the owner's confirmation
  "5de2f1b1e2eebf58e0c9291b8822264531f71e303126e03230613aaf41819d33": "\u2205", // ∅ MMEtc "Q": 0606_s19_qp_11 PDF p3; awaiting the owner's confirmation
  "3d9cf8753e4b644ea054958bf5a65d718222150168630f152066c4763767aa59": "|", // | MMVariable "q": 0580_s23_qp_13 PDF p3; awaiting the owner's confirmation
  "64c2259b29639c1e12e79efa600146e7ea49b34876ff112df8643ad1a9ddec05": "\u211d", // ℝ AllAndNone "R": 0606_s25_qp_23 PDF p4; awaiting the owner's confirmation
  "1207252dc1fde0403848156139b6d2cbedebc86e5cb8849f02eea01536dd1d1c": "\u2211", // ∑ AllAndNone "R": 9709_s25_qp_62 PDF p4; awaiting the owner's confirmation
  "c93821ae85c2cffd7572c0b3654519666064b40acc9e79319f911a4b7b2f14e2": "\u03c0", // π AllAndNone "r": 0580_w25_qp_42 PDF p2; awaiting the owner's confirmation
  "3842118ee464d9b323a36f47be4c8a8068f96b278c47fe253595aacc325eb05c": "\u03c0", // π AllAndNone "r": 9709_s25_qp_12 PDF p6; awaiting the owner's confirmation
  "7d5d5781a72b9ef67256a25131b3d452fa789d648d0b018fdfaf12e607a32c09": "\u0394", // Δ AllAndNone "T": 0606_m25_qp_12 PDF p2; awaiting the owner's confirmation
  "9156e95e3524df91a9f85c72591db7dae8ef125aa7e814b46d4392f5143e1d86": "\u222b", // ∫ AllAndNone "y": 9231_w25_qp_21 PDF p6; awaiting the owner's confirmation
  "5c696a629853a5a3e5817c5e5b0de307bb00a3127a8ebfe7c597895d0c095301": "\u2282", // ⊂ MMRelation "1": 0606_s19_qp_11 PDF p3; awaiting the owner's confirmation
  "1600f9d648684d015093df13f2805071d8173df2475ca1411147b2393a7d41b0": "\u2208", // ∈ AllAndNone "!": 0606_s25_qp_23 PDF p4; awaiting the owner's confirmation
  "2808b4cfda4b023ff8487316c667a8593bcadb4478ef7a270db18a7dc19c42e4": "{", // { MMVariableA "#": 0606_s20_qp_12 PDF p2; awaiting the owner's confirmation
  "351903cb93cf3a4dcd3c14862f1408d91cd619bce88cedc5d099259293a56e3a": "}", // } MMVariableA "-": 0606_s20_qp_12 PDF p2; awaiting the owner's confirmation
  "efd6e8093f2342bde8aa74bc5e3dc9bad8d76dccdccb047abbfeade386303da6": "\u2130", // ℰ AllAndNone "%": 0580_w25_qp_21 PDF p6; awaiting the owner's confirmation
  "d319f5ce0e17e82a56241530b0e8a7b74cbc2d3b6166a3f5a4be2f957181243a": "{", // { AllAndNone ")": 9709_s25_qp_61 PDF p10; awaiting the owner's confirmation
  "44c49d43c05bd87bac807eb5f42d32b941c25447df694882e9acee8ba45eed53": "~", // ~ AllAndNone "+": 9709_s25_qp_62 PDF p7; awaiting the owner's confirmation
  "12865a1bdc16ac769dc1efa98953056f7bb0cb4bcd77a25826db6c9c87b44160": "\u222a", // ∪ AllAndNone ",": 0580_w24_qp_21 PDF p9; awaiting the owner's confirmation
  "48ec95f69f6af3bc4d8385273220691a085522927a35ef33b73ffa44f83e57f0": "\u03c9", // ω AllAndNone "~": 9231_w25_qp_33 PDF p3; awaiting the owner's confirmation
  "4b0ab1ae0a370f9ad39a3c398bf8423f0b1a995d0622dd18299f12b697003123": "\u03c9", // ω AllAndNone "~": 9231_w25_qp_32 PDF p3; awaiting the owner's confirmation
  "3c4acc42cfa2d94357077568bee3b1b4741b0477f18de60b7a99966cd496047c": "\u2248", // ≈ MMRelation "á": 9702_s23_qp_42 PDF p3; awaiting the owner's confirmation
  "5fabe4c2d58e38b124d0114ea54ee662c47a9a02eb9eaf7f7f70952c6136cbaf": "\u2248", // ≈ AllAndNone "á": 9702_w24_qp_42 PDF p3; awaiting the owner's confirmation
  "28d6b7cec96aff4e4a63ef9eeab23daaecd4e29e2472b564426d2864e13db77f": "z", // z AllAndNone "ᴢ": 9231_w25_qp_21 PDF p16; awaiting the owner's confirmation
  "ef383bc7daffe73fbea53b7aeae2af80049dbdb0026c857b6ac1bc4a352b193d": "\u00b0", // ° MathSymb "◦": 9709_s09_qp_1 PDF p3; awaiting the owner's confirmation
  "dd9cbac20dae931bb9b2aea55bbd10633ad171f49c15bae2f0aef294e4bd8d66": ".", // . AllAndNone no text: 0607_s24_qp_12 PDF p4; awaiting the owner's confirmation
  "726ac6b02e13dad58ce5ceb14a9adc30c5e33e70016945e45ce199f62968968b": "\u221a", // √ NewMathExtn no text: 9709_s22_qp_13 PDF p7; shape confirmed by the owner 2026-12-28
  "595a681efec13e07887e5e3c2b6802194f561c243f3c53f8d203f95c902e042d": "\u221a", // √ NewMathExtn no text: 9709_w22_qp_21 PDF p6; shape confirmed by the owner 2026-12-28 (the glyph is the root's hook; the owner: "a fragment of the root, but it is a root")
  "48a9ebb4dac050106fb48af2d43e034c3035266476361010f0b1e964bf7f48c8": "\u2130", // ℰ MathematicalPi-Two no text: 0580_s24_qp_23 PDF p5; awaiting the owner's confirmation
  // MathematicalPi-Three's brackets and MathematicalPi-Four's set signs in a
  // subset with no text (Cambridge 0606 w17 Paper 23 Q2, PDF p3: "(A ∪ B) ∩ C′",
  // "(A ∩ B′) ∪ C"). Rendered and compared by Claude on 2026-12-28.
  "3e30d40893eeb19fdff74c302392c6d55972edfa805f077110a49245bd374dc3": "\u0028", // ( MathematicalPi-Three no text: 0606_w17_qp_23 PDF p3; shape confirmed by the owner 2026-12-28
  "68ba82a3b3f84820411fdd865f03d359cb753c163f63347e55658ca0ce6d84e8": "\u0029", // ) MathematicalPi-Three no text: 0606_w17_qp_23 PDF p3; shape confirmed by the owner 2026-12-28
  "01bfd2975543d36e7f702aff7ed7d805dd1cd645758a84e328fd3e56c8e01840": "\u222a", // ∪ MathematicalPi-Four no text: 0606_w17_qp_23 PDF p3; shape confirmed by the owner 2026-12-28
  "36c257338360b4ff4039213a87467996cbe00f37cc6196d713f7fde6457c27be": "\u2229", // ∩ MathematicalPi-Four no text: 0606_w17_qp_23 PDF p3; shape confirmed by the owner 2026-12-28
  "9a324f275ea9e3a50f89f2189504ce77f8a7548df672056a9c448b87d72bd70c": "\u0394", // Δ MathematicalPi-One no text: 9702_w11_qp_21 PDF p3; awaiting the owner's confirmation
  "e87b46b901d8ef284c1836ad241be1c3cd246039acd1963f4cb8dc86320dc26c": "\u2a7d", // ⩽ MathematicalPi-One "Ğ": 0580_w13_qp_41 PDF p10; awaiting the owner's confirmation
  "a6392a43a3b9ef9efae157d07c1eeeb19a3c5b5d4d19d7889494ee2a9fd7345c": "(", // ( MMVariableA "a" (AllAndNone: 9709_w24_qp_21 PDF p4): 9231_w20_qp_23 PDF p15; awaiting the owner's confirmation
  "d495e63df125e1f732aba1e9d679d385aaf27f802091f53100d7050599b697ba": ")", // ) MMVariableA "k": 9231_w20_qp_23 PDF p15; awaiting the owner's confirmation
  "06bf6bd8180c4e6e0f911db68febc51292df6f3eba7a469adb3ed377da55a013": ")", // ) AllAndNone "k": 9709_w24_qp_21 PDF p4; awaiting the owner's confirmation
  "1563a9f6cdc2dc4b59d3b855b233a314760c875697635128fcadb6af63ec7446": "|", // | AllAndNone "q": 0580_m25_qp_22 PDF p13; awaiting the owner's confirmation
  "af4d44f27c58d117e2e0684a911b59b85f4ddbd9f3ca30ccdb94160f8e7b4571": "\u222b", // ∫ AllAndNone ";": 9709_s25_qp_32 PDF p16; awaiting the owner's confirmation
  "fdd9f20f27e9f0981cde6076ebbc9ee122099b28cfb3f3d8043161dff36fb4ae": "\u22ee", // ⋮ MMEtc "h": 0607_s20_qp_52 PDF p6; awaiting the owner's confirmation
  "0e3dbf92ce54881994511ca2c6c0baf17e51eca19dd147959a839fa945ab97f6": "\u2248", // ≈ Helvetica no text: 9702_m21_qp_33 PDF p9; awaiting the owner's confirmation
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
  // Arial's dots around a numbered gap ("The solution is the ……1……"). Many
  // subsets keep no glyph names; those that do call it "elipsis"
  // (glyph-identity.js windowsNames). Rendered and compared by Claude on
  // 2027-01-02; adding them was approved by the owner that day.
  "8c11a89411e292898dd00a87422212e629ceceec80b1a25749a92cd655784797": "\u2026", // … Arial, ArialMT: 0408_s18_qp_22 PDF p4
  "502cb9ca27a3531060c9553fd4a8ab3c76b441858c8998b65d462cb9f9fc7a3a": "\u2026", // … Arial-BoldMT: 0490_w20_qp_12 PDF p3
  "5b675dcdcdfcc87369bb65623e9b7b24acf4feb94892d7024ce06844f9616b27": "\u2026", // … Arial-ItalicMT: 9093_s21_qp_11 PDF p2
  // Wingdings' own arrows and circled numbers, for subsets that leave out the
  // names windowsNames reads (an arrow in 0626_y17_qp_5 PDF p7). Compared and
  // approved with the dots above.
  "028fb1c75c328eb581fe838753c88d841134851881a7e6589bdfd15c6b1b3945": "\u2190", // ← Wingdings-Regular barb2left
  "568f699a7c652c84df4337299bc5dd18c0c7ae33cf9a440413d5b5ee82d1d5e5": "\u2192", // → Wingdings-Regular barb2right
  "c4ff6d789634d5966b9d7359c90d29ac0b1f411500314e5a463e5692271d13f2": "\u2192", // → Wingdings3 b2right
  "36ffb05421cf8fd6d4c78a21139e24d0b1f2d7859754d334f3439ebe5385ad2d": "\u21e8", // ⇨ Wingdings-Regular bright
  "c23d1a7e851da5f85970a46b8dd9190b9caeef1e2c6098a43308a0673c0338d9": "\u278a", // ➊ Wingdings-Regular onesansinv
  "0f03d258b2743fbf1f612d9d7626198470b4bf5c0be17e5f0b2e2da69a995352": "\u278b", // ➋ Wingdings-Regular twosansinv
  "9a6f46688891fc2fef8874978a3d7c5230b5b4c75d8e2d45cc0669c240b0eb9e": "\u278c", // ➌ Wingdings-Regular threesansinv
  "57398dcce295f6acedba2ac7ef3f7c6f6b1bb92337efec7fe6579bdcb3ec9279": "\u278d", // ➍ Wingdings-Regular foursansinv
  "56ad722c99d9faaaf0cbdad1488cdbdc15b01f985c3d43f8038a72002b9c1786": "\u278e", // ➎ Wingdings-Regular fivesansinv
  "c185e73895beb2f76e118557dcb90934615af2e7982357ac56c1921f2a292a5e": "\u278f", // ➏ Wingdings-Regular sixsansinv
  "4bfcb4d72af17634c2ada182faed4e3a97110beab06f6911abf28a8e0db5d0a4": "\u2790", // ➐ Wingdings-Regular sevensansinv
  "d02963b51f975ff4a00a380f013dcc56bf1f0a122ca486a7fa23ca727cc4cf3e": "\u2791", // ➑ Wingdings-Regular eightsansinv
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
  // Set signs, ⩽, ↓ and letters under vector arrows drawn as shapes in IGCSE
  // mathematics papers, whose place in the text is blank ("Shade (A  C)  B'").
  // From a sweep of the shapes that stand between printed text in a line of
  // the 0580, 0606 and 0607 papers not held for checks. Rendered and compared
  // by Claude on 2026-12-26; awaiting the owner's confirmation.
  "path:efe4717cc9b1fab86e11aea0c286fd106edd8dc399b9648c683031d817cfd203": "\u2130", // ℰ drawn: 0580_s05_qp_2 PDF p5; shape confirmed by the owner 2026-12-27
  "path:816f335e922ab7ce4fb9d1553abfbaf84daa2b1df378c226f0561035fcfbda1a": "\u0046", // F drawn: 0580_w09_qp_11 PDF p7 (2 papers); shape confirmed by the owner 2026-12-27
  "path:5572f528a8740861d9924ed6d0c653626ea4f2fc2c6ccada91266c51ffa685d1": "\u0047", // G drawn: 0580_w09_qp_11 PDF p7 (2 papers); shape confirmed by the owner 2026-12-27
  "path:04dbd51e9281a2a63f695c60fc30c90998648ca88ea77bbb48cca4ec52355b85": "\u2130", // ℰ drawn: 0580_w11_qp_23 PDF p7; shape confirmed by the owner 2026-12-27
  "path:8888e3c2b75cbad8c7b44f6304f54bb846467dbe1bd065f8ff44539c316fcc96": "\u2130", // ℰ drawn: 0580_s12_qp_41 PDF p14; shape confirmed by the owner 2026-12-27
  "path:9e19d3dea5245b4c975a5cf84057bc987dec7c8c1b7a843a437c18be966119ed": "\u2130", // ℰ drawn: 0580_w12_qp_43 PDF p13; shape confirmed by the owner 2026-12-27
  "path:7188e5ef5d3346650f1aa9841b0af0604441d5ce158ea3ec9102c85708e0a574": "\u2130", // ℰ drawn: 0580_s14_qp_23 PDF p8 (2 papers); shape confirmed by the owner 2026-12-27
  "path:65ccc8cc5ccd2fde6f1465b139fcff708c9c488ad8185ed299226a85469e5e48": "\u2229", // ∩ drawn: 0580_m15_qp_42 PDF p4 (13 papers); shape confirmed by the owner 2026-12-27
  "path:6f22c6dcf9ec031bb56824cb54cc9e3947d7c5c2e1ae63eb842736a61b129d54": "\u222a", // ∪ drawn: 0580_m15_qp_42 PDF p4 (16 papers); shape confirmed by the owner 2026-12-27
  "path:9ac0437a890d0424562d20f35bb29ca7961546147c2fd4cddbd9b4965988b854": "\u2193", // ↓ drawn: 0580_w18_qp_11 PDF p4; shape confirmed by the owner 2026-12-27
  "path:19ed3761d7200b25b0fb440095222d6110767d234d1f735d0074cfe24874d858": "\u2208", // ∈ drawn: 0606_w10_qp_13 PDF p3; shape confirmed by the owner 2026-12-27
  "path:e1362999575932ffe25dec888fd7b9289863b053e05966dff0a453e03f3e69b2": "\u2208", // ∈ drawn: 0606_s11_qp_22 PDF p12 (2 papers); shape confirmed by the owner 2026-12-27
  "path:b1198b55496146892906ddd5ba9d3109a825831400c020f01c93b574dfa67434": "\u0050", // P drawn: 0607_w11_qp_2 PDF p6; shape confirmed by the owner 2026-12-27
  "path:2deb5285206b0ffa5fe11615142f002184d82b75ac0e94db3dd7dd7d51378018": "\u0051", // Q drawn: 0607_w11_qp_2 PDF p6; shape confirmed by the owner 2026-12-27
  "path:f4893fdf678fb1fefaa952b3bf601a72c40d0defc1d65c0be120e3a00429c960": "\u0051", // Q drawn: 0607_w11_qp_2 PDF p6; shape confirmed by the owner 2026-12-27
  "path:6db0160d8d7459d46dc2c770490b3efecaaee9c238c8ff2738d32995137debb4": "\u004f", // O drawn: 0607_w11_qp_2 PDF p6; shape confirmed by the owner 2026-12-27
  "path:25eb99c8028e212c630c1b6adaef44dcd3bba3902d429bd552909f4845741c18": "\u0052", // R drawn: 0607_w11_qp_2 PDF p6; shape confirmed by the owner 2026-12-27
  "path:517d4284b755a806a7f96dc6b31cb32fb902b4aea8b83d1df8efb87192de2904": "\u0050", // P drawn: 0607_w11_qp_2 PDF p6; shape confirmed by the owner 2026-12-27
  "path:3b57886b5723a590ba2bbdad7ee29e64e14b254a72815fbc4fdd87a2f3da6010": "\u004f", // O drawn: 0607_w11_qp_2 PDF p6; shape confirmed by the owner 2026-12-27
  "path:6abb70452f30e83c081de03a2ea5f77b09f2c33928843b3dddbe046329473e26": "\u0051", // Q drawn: 0607_w11_qp_2 PDF p6; shape confirmed by the owner 2026-12-27
  "path:703ee5eec078d813cb1bf5c9ad045c40af8c4546e106c6ae4fae4d3c34bfd9cc": "\u0041", // A drawn: 0580_s14_qp_43 PDF p8 (under a vector's arrow, twice); shape confirmed by the owner 2026-12-27
  "path:2f1fbf1635d791e50b3bc1d0aa7036ab0c996a054458e52a3165103ddf8cd6b9": "\u0042", // B drawn: 0580_s14_qp_43 PDF p8 (under a vector's arrow, twice); shape confirmed by the owner 2026-12-27
  "path:b2ceec6d0fba269c2e0076b6580054f48395dfd4e82bf08352f2b4e81f6bbb86": "\u2a7d", // ⩽ drawn: 0607_s18_qp_12 PDF p8 (3 papers); shape confirmed by the owner 2026-12-27
  "path:73da895b04164d41d07f2ddefce5f33cc3feac20d76c5c81ed3aa717292f39bb": "\u2a7d", // ⩽ drawn: 0607_w18_qp_13 PDF p7; shape confirmed by the owner 2026-12-27
  "path:9d13e674fb2ebe64c32163fd70789c44e484a32aa4679cb6ba449b558df82e58": "\u2a7d", // ⩽ drawn: 0607_w19_qp_11 PDF p7 (2 papers); shape confirmed by the owner 2026-12-27
  "path:6e4ff64538d9d16dfedf754f85a1f069676ecb28a4250722795ec5f2a9be5b95": "\u2a7d", // ⩽ drawn: 0607_w19_qp_12 PDF p7; shape confirmed by the owner 2026-12-27
  // Operators of Word equations drawn as filled outlines (IB Chemistry
  // 2024-2025): "×" in "% atom economy = … × 100" and in worked values
  // ("8.31 × 298"), "−" in "−Ea/RT" and in exponents ("10⁻³"). IB Chemistry
  // HL Paper 1A TZ1 May 2025 Q26 (PDF p14) and Q31 (PDF p17); HL Paper 1
  // Nov 2024, PDF pp4 and 10. Rendered and compared by Claude on 2026-12-23;
  // awaiting the owner's confirmation. The drawn "=" and "+" of the same
  // equations are identified but not shipped: read into "ln k = … + ln A"
  // rows they cost the MCQ reader the fraction (Nov 2024 Q20).
  // The brackets of a figure's label drawn as filled shapes around a
  // fraction, "B (π/4, 7)": Cambridge 0606 s10 Paper 12 Q12 EITHER, PDF p6.
  // Rendered and compared by Claude on 2026-12-26; confirmed by the owner on
  // the check page, 2026-12-26.
  "path:eaf17a08ada9876d2c0b1db96d2e50fca2d20acd576f11d759403c54e7b8bf08": "(",
  "path:7ce6096df816ae22ba6d524054ed6979250e7b7c1aaf725c82cc3f30c04f6158": ")",
  "path:8327fab0242a4e95d75e0d8b05e8363fc3fd02116dcac3453344f9f5bedbe4b9": "\u00d7",
  "path:b3c442cc75cd0e776953ae7bd2ac03d499220a8aa1853273193ddb46fe269b01": "\u00d7",
  "path:4588eb4b45f3f4803e822ab4863fa07a1539d7ebdcd9cfec93d4a52f747d027f": "\u2212",
  // The thinner exponent minus of "× 10⁻³", IB Chemistry HL Paper 1 Nov 2024
  // Q4 D, PDF p4. Rendered and compared by Claude on 2026-12-23; awaiting the
  // owner's confirmation.
  "path:a190ea8a6b824b1d5c0f08723f5071f04eb37201fe8ed879e223b15e97906fba": "\u2212",
  // Reaction and decay arrows drawn as one filled outline between the pieces
  // of an equation (Cambridge 2024-2025 written papers): 0654 w24 Paper 42
  // Q8(b) PDF p15 and Q11(c)(i) PDF p21, 9701 w24 Paper 42 PDF pp2, 10, 12, 17;
  // 9702 s25 Paper 22 Q7(b)(ii) PDF p17; 0625 s25 Paper 42 Q9(b)(i) PDF p18
  // (a long arrow). Rendered and compared by Claude on 2026-12-23; awaiting
  // the owner's confirmation.
  "path:3ea688fc8c863a837f08ad7e2c9225cdc026da843143213e6aa9c06da3c77b03": "\u2192",
  "path:d32baccc66bdfb1f618ec3425a8dbe7fc1ca137d9d1a31c6919e0f5c2251d5f4": "\u2192",
  "path:28171310080bdb49a51accaf30bb782fc4949510daa785a90ed612f8b3c893e1": "\u2192",
  // Italic θ drawn as a filled outline in Arial prose and in "1/tan θ"
  // (Cambridge 9702 w10 Paper 36 Q1, PDF pp3, 4 and 6). Rendered and compared
  // by Claude on 2026-12-23; awaiting the owner's confirmation.
  "path:dcb589567a7115a8ae35593aadca4dcce38792579c85619341d84a3d0f586c84": "\u03b8",
  // Sweep of the 2019+ papers and schemes of 0580, 0606, 0607, 9231, 9701,
  // 9702, 9709 and 0625 (3,807 documents): the shapes of fonts whose codes do
  // not say what is drawn that had no entry. MMVariable's one-piece brackets
  // and integral pieces, MathType's MT Extra and Euclid fonts of the schemes,
  // the piece fonts coded as Latin-1 letters. Each read on a rendered page by
  // Claude on 2026-12-25; every line awaits the owner's confirmation.
  "d5968c05081d1a3cee3b8bcf627b73a04da278d21c9fa6700535a26e4fc9e83c": "\u2320", // ⌠ MMVariable "c": 0606_s24_qp_11 PDF p8; awaiting the owner's confirmation
  "7d2b010c956be645cb1652c7d2c02ac75fa6727e622abec8d0921969ee3fc8ce": "\u00b0", // ° AllAndNone "c": 0580_w25_qp_23 PDF p14; shape confirmed by the owner 2026-12-27
  "faf99d327d87dff89418596b006f0a8bb3ea99c7c61f95e7cd745ef472f56a6e": "\u2320", // ⌠ MMVariable "c": 9709_w24_qp_33 PDF p15; awaiting the owner's confirmation
  "645f9d717a944cf092998bbffdec4bebc70fae732593737a18e362a295ed20dc": "]", // ] AllAndNone "D": 0580_s25_qp_33 PDF p17; shape confirmed by the owner 2026-12-27
  "c785f934dc9cfca40cd52ada3bb61bb73d4c42067f38277838f33139a6953a1f": "\u23ae", // ⎮ MMVariable "d": 0606_s24_qp_11 PDF p8; awaiting the owner's confirmation
  "3e2a52ab99031c01577b31cc47c0c09324d385891273a530a438bdf3d88e21c9": "\u23ae", // ⎮ MMVariable "d": 9709_w24_qp_33 PDF p15; awaiting the owner's confirmation
  "d90b962ed8aa8241cfe73c30f0aad511f0a578f969d9746f11dc3f3e1da95816": "\u2208", // ∈ MMBinary "d": 9709_s24_qp_13 PDF p16; shape confirmed by the owner 2026-12-27
  "e2716180dc87c1af496470f4918bc3012c7734b47cc3086cc78562388b57f3b1": "\u2130", // ℰ KunstlerScript "E": 0580_s25_ms_13 PDF p8; shape confirmed by the owner 2026-12-27
  "7ad7d36f70bc279ad93821804c4a3cf5b31378c2c5177923ee2f9f2317e2407c": "\u2321", // ⌡ MMVariable "e": 0606_s24_qp_11 PDF p8; awaiting the owner's confirmation
  "0101a4161d74f9a7dbbdff7d9254dd3b06fa0f649b7c5dcd38a9a47f6c94622c": "\u2321", // ⌡ MMVariable "e": 9709_w24_qp_33 PDF p15; awaiting the owner's confirmation
  "e15428f353f122d2f11aa0a97eae68cb899e230344c70a92f636babbcb4f5005": "(", // ( AllAndNone "e": 0580_w25_qp_23 PDF p6; shape confirmed by the owner 2026-12-27
  "541b763084fdcccb7008927e1df55eecfa2ab5836535111ae0471ab2aec6de22": "(", // ( AllAndNone "f": 0580_w25_qp_23 PDF p6; shape confirmed by the owner 2026-12-27
  "9a5ac6fd09dea8f60859f6448ca5e8c063cba7370b2580923f0e67bd832f2d0d": "\u22ef", // ⋯ MMEtc "g": 0607_s24_qp_51 PDF p2; shape confirmed by the owner 2026-12-27
  "56fbfcd412763a0915c47c0251b11084766f4ad07fd0fcd5f1a9d6cad912c13c": "\u22ef", // ⋯ AllAndNone "g": 9231_w25_qp_43 PDF p11; shape confirmed by the owner 2026-12-27
  "a9ad8edec1863707caa431e81547457c587eaf33c5e43c12d94404ae4095d9ec": "\u2209", // ∉ MMNegate "g": 0607_m21_qp_32 PDF p12; shape confirmed by the owner 2026-12-27
  "33abc1313dbd5f69b3ef73dd13ec7504bed70d214154285a1495d8a0cd3ac77c": "\u22ef", // ⋯ MMaEtc-Regular "g": 0607_w23_qp_61 PDF p3; shape confirmed by the owner 2026-12-27
  "996472999db69cf9e8fcd501d7d30e2312fcb712334d353b1fc13ca77cf1a245": "]", // ] MMVariableB "H": 0580_s22_qp_11 PDF p10; shape confirmed by the owner 2026-12-27
  "0d70ba9de57f7c4ec2788eff1d4f50dde19ef67748d8476db3754788a8b0fa75": ")", // ) MMVariableA "i": 0607_m24_qp_42 PDF p12; shape confirmed by the owner 2026-12-27
  "bc5c1279ed2174550049ab1a5a7d3ee88549016071b55612a6592b10c5b12579": "\u03b8", // θ MMGreek "i": 0606_m24_qp_12 PDF p3; shape confirmed by the owner 2026-12-27
  "e3396a4f26b67fcccb02876e51825b07884f81f18efeb937929e4d47df30d60b": "\u222a", // ∪ AllAndNone "j": 0607_s25_qp_11 PDF p8; shape confirmed by the owner 2026-12-27
  "2c9752e9ad603ca85d0d7091d5b3a8f4f3dc287996a8b4d5d45bef46b6bae080": "\u2229", // ∩ AllAndNone "k": 0607_w25_qp_31 PDF p7; shape confirmed by the owner 2026-12-27
  "f00cb161cb8be9db5bb02b36294f35208c1785443673570d70450f46d2024400": "\u2032", // ′ MMEtcBold "l": 0580_s23_qp_41 PDF p18; shape confirmed by the owner 2026-12-27
  "5b6f0923e07f6c90f2c36be5af760da6e45aa9d3f59d9abc60a0667b4f4fb87b": "\u2115", // ℕ MathematicalPi-Six "N": 0607_w21_qp_31 PDF p4; shape confirmed by the owner 2026-12-27
  "1409456320d27fb89fb68e184426f063468ef5232ff813350eca11d8f944faca": ")", // ) AllAndNone "o": 0580_w25_qp_23 PDF p6; shape confirmed by the owner 2026-12-27
  "ecbf9808b129dc7bf60641f7e895d80734b33a9fc0e877cbef4f0ebcc35bd209": ")", // ) AllAndNone "p": 0580_w25_qp_23 PDF p6; shape confirmed by the owner 2026-12-27
  "db6f0b71d5e3243bf6ac4c18259b519fe57f8075b235929bd14a666b976f2861": "\u211a", // ℚ MathematicalPi-Six "Q": 0607_w21_qp_31 PDF p4; shape confirmed by the owner 2026-12-27
  "b17e558a3634c227ded94ec4f8c709044206d14b6ab3e46eed2d0843a38686b0": "\u03a3", // Σ MMGreek "R": 9709_s24_qp_62 PDF p3; shape confirmed by the owner 2026-12-27
  "488f826a4053f0ae45c41a43dd86e7ea9006025ad553d820e44f80bc60aa6480": "\u03c1", // ρ MMGreekItalic "t": 9702_s19_qp_41 PDF p8; shape confirmed by the owner 2026-12-27
  "876fc32335739d5edcba65797fc28858a64bc3722cc1db3530af70d6d6dd7f82": "\u03c3", // σ MMGreekItalic "v": 9709_m24_qp_62 PDF p12; shape confirmed by the owner 2026-12-27
  "aa6b1f252383656ec8418f27983751d0f27c8196c32bb1012857301d845c8739": "\u03c3", // σ MMGreek "v": 9701_m23_qp_42 PDF p18; shape confirmed by the owner 2026-12-27
  "b646d88324d8aafe67f6f94308705ad0b1bd750ce2f080703ea8a7e28df85308": "\u222b", // ∫ MMVariableBold "y": 9709_s24_qp_31 PDF p12; shape confirmed by the owner 2026-12-27
  "59f4fbab8af40aa291a1a773c4ecb3d6cf60723c759f220856648be194194f82": "\u2124", // ℤ MathematicalPi-Six "Z": 0607_w21_qp_31 PDF p4; shape confirmed by the owner 2026-12-27
  "d6539bf2005734db79a5a7582a187356a25c46bdca9a231fc279f24a631b3032": "<", // < MMaExtra-Regular "1": 0580_w21_qp_32 PDF p12; shape confirmed by the owner 2026-12-27
  "50b81f2e00005ca796111cebd2dd185c09b0a54c1e9d8e43e4196297ea917509": "<", // < AllAndNone "1": 0580_w25_qp_12 PDF p15; shape confirmed by the owner 2026-12-27
  "1f944397b6d34e2147c7f0bba427c613e4baa7d7b2f5298d1b778e9deeacd8a7": "<", // < MMExtraItalic "1": 0580_s22_qp_11 PDF p4; shape confirmed by the owner 2026-12-27
  "c3a1d0211be63d5d0e5019edd61b4c5c22fb7a5878e11a3fb7a66e5dfc935eaf": ">", // > AllAndNone "2": 9709_w25_qp_51 PDF p3; shape confirmed by the owner 2026-12-27
  "f8aace08505d64b216c42f26f5c853eafc9cf390620df30538c3fe471cbca65a": "\u21a6", // ↦ AllAndNone "7": 0606_w25_qp_11 PDF p7; shape confirmed by the owner 2026-12-27
  "dd05fa3f21c7e25d60b188ac5981763ec63ed38b0e890fc094c5a930073c4360": "\u2260", // ≠ AllAndNone "!": 9709_w25_qp_51 PDF p3; shape confirmed by the owner 2026-12-27
  "eaa11b945ef00cb61c2e9d50b1612c39e056c4e0a9dea78e0b3f9dcb0025aec6": "{", // { MMVariableA "\"": 0607_s19_qp_33 PDF p14; shape confirmed by the owner 2026-12-27
  "62dacdd2fd7c2aafc9ca7247cfa6b703382efe186027847f0c04930fac5972aa": "\u00d7", // × MMBinaryBold "#": 0607_w22_qp_51 PDF p10; shape confirmed by the owner 2026-12-27
  "a8a160fc6166d2123a0cc637aa484721855a140f031c5253ca2d230140268cdb": "\u2264", // ≤ AllAndNone "#": 0580_m25_qp_42 PDF p10; shape confirmed by the owner 2026-12-27
  "37992cd37361bf23ff33bacf280f7cd680bf50fe7b76e3eddcae7372a976dfcc": "\u00d7", // × MMaBinary-Regular "#": 0580_w19_qp_13 PDF p2; shape confirmed by the owner 2026-12-27
  "df69ef6c7dec3e224d25a2e4392906fcdace49fce101d38f1804e4fb2c36ed45": "\u00d7", // × AllAndNone "#": 0580_w25_qp_23 PDF p8; shape confirmed by the owner 2026-12-27
  "e5b5e7f71f12721d062c3c998a3431ca31d766cfc645dcfad936f391071badce": "\u00f7", // ÷ AllAndNone "'": 0580_w25_qp_23 PDF p7; shape confirmed by the owner 2026-12-27
  "0a6f71e242c669bce7c91f2ecef40459f37892fcf9d9884ae55370ac751a0df3": "{", // { MMVariableA ")": 9709_s24_qp_62 PDF p10; shape confirmed by the owner 2026-12-27
  "48ccddfa86b42ee2d7df509f84b0becaeb77eaeba8a78b1cdea61684a07cc7b9": "~", // ~ MMRelation "+": 9709_m24_qp_62 PDF p6; shape confirmed by the owner 2026-12-27
  "e5c80f05ddf76c96a582629a7c7ba8d5b87809dcbe4a47da7c2850fe11ab76cf": "}", // } MMVariableA ",": 0607_s19_qp_33 PDF p14; shape confirmed by the owner 2026-12-27
  "feaeed111ad742286ef33577348eb923c37b1d532298ed980194c61f2d53ad14": "\u2193", // ↓ MMArrowBold ".": 0580_w19_qp_11 PDF p2; shape confirmed by the owner 2026-12-27
  "3d5a0574764d44556a9264ff77f9bed992f4b5bcd1f01073b2baaacb08267cbe": "\u03a3", // Σ AllAndNone "/": 9709_w25_qp_51 PDF p5; shape confirmed by the owner 2026-12-27
  "eabb04f6084ec9d40eb7f3e4b0d24fcfccceec1bd39d12856bddeee318fe01b0": "[", // [ AllAndNone ":": 0580_s25_qp_33 PDF p17; shape confirmed by the owner 2026-12-27
  "f921879cb0fd4293c4490e4c618931ba3b46fdcda5c7ebb12b59e98b3b48cc22": "|", // | MMRelation ";": 0607_w23_qp_12 PDF p5; shape confirmed by the owner 2026-12-27
  "8e65434b48321e01808aad2561355cd55d88223f1f78be450d529e6359f05194": "\u2a7d", // ⩽ MathematicalPiLTStd-1 "<": 9702_s24_qp_35 PDF p4; shape confirmed by the owner 2026-12-27
  "302d670bfb4195f3d1b49070873caf617e4b14beabcc5f193668f8d02e1f7982": "\u222b", // ∫ MMVariableD "<": 0606_s24_qp_11 PDF p16; shape confirmed by the owner 2026-12-27
  "5ce2c4f2103b9b5bcf00a04080eca22930f4184d368cf3460e668a1fd9ffca42": "[", // [ MMVariableB ">": 0580_s22_qp_11 PDF p10; shape confirmed by the owner 2026-12-27
  "7add29987c1cc5054d1b82de6d49a18f6d2727cf92e290823fe16e856286933d": "\u221d", // ∝ MMRelation "?": 0607_w21_qp_42 PDF p16; shape confirmed by the owner 2026-12-27
  "2f913f01904064afb6f6e92158654092b3d1670ee47bda132dd52b2722f2fba4": "\u221d", // ∝ AllAndNone "?": 0607_w25_qp_43 PDF p10; shape confirmed by the owner 2026-12-27
  "3f419498cf7f996e87046abcff62d0216a090221330d08d9e2e1fc443ed7e5c9": "\u03c7", // χ AllAndNone "|": 9231_w25_qp_43 PDF p3; shape confirmed by the owner 2026-12-27
  "b08ef064e076e5c468d716bc4c674520704d169b57195a08669b513def25e538": "\u03c7", // χ MMGreekItalic "|": 9231_s23_qp_43 PDF p12; shape confirmed by the owner 2026-12-27
  "fc3fcd7320ffa29e7087ae236c21b8c64192b493ede0045657e87f9bf4126513": "\u03c9", // ω AllAndNone "~": 9231_w24_qp_33 PDF p10; shape confirmed by the owner 2026-12-27
  "856735b3444510cf445105e2a25f574a28c5fd31fc85b4eefa56e63a683d102f": "\u00d7", // × EuclidSymbol "´": 9709_m22_ms_42 PDF p7; shape confirmed by the owner 2026-12-27
  "20dde97dce50923b28a76cc884b6a271613d7cb611afde7f08b0e310a35b37d2": "\u239b", // ⎛ EuclidSymbol "æ": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "08248bb32291c49346d838fc9854ebcbf80e079b18c68befa0abf5bf9e7a4a92": "\u239c", // ⎜ EuclidSymbol "ç": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "860505817e858cf0e8c3e555bcb758b12f9c43cd84522038e971e2287cb88e27": "\u239d", // ⎝ EuclidSymbol "è": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "e73886f38f76fe55b627f005d98f8e524e4017711e23e7495a09fd2821ae1e35": "\u23a1", // ⎡ EuclidSymbol "é": 9709_m22_ms_32 PDF p12; shape confirmed by the owner 2026-12-27
  "52d2992bc115c0e114f6ade0880abe184da3942c48480d9ca4c71672b7972317": "\u23a2", // ⎢ EuclidSymbol "ê": 9709_m22_ms_32 PDF p12; shape confirmed by the owner 2026-12-27
  "ada1783efc8c10ab1881270870a1c6303ccd2d4deb4e41881fb6cf5c1051c684": "\u23a3", // ⎣ EuclidSymbol "ë": 9709_m22_ms_32 PDF p12; shape confirmed by the owner 2026-12-27
  "3c69472218b5109c2a16bbe8295877012a83d96f9dac3b7ad94688a0ab42d0da": "\u23a7", // ⎧ EuclidSymbol "ì": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "6590bea5030042d99dcafd456fad8e42a4e050ff589b4f4fc9a97906e18a2956": "\u23a8", // ⎨ EuclidSymbol "í": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "c681b4f1f909bc3859e44c436281ef480f0f700c9894dc019500ecc51c6cac0e": "\u23a9", // ⎩ EuclidSymbol "î": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "b988bd311ef20515c52a788eda8f40240e4e9573d02ba14fd6762ec32264cb5b": "\u23aa", // ⎪ EuclidSymbol "ï": 9231_w21_ms_42 PDF p9; awaiting the owner's confirmation
  "044001b247368eb2f8f426b4b898e11475e2dc1b0571bdb0e8b468dc31aa341c": "\u222b", // ∫ EuclidSymbol "ò": 9709_m22_ms_62 PDF p10; shape confirmed by the owner 2026-12-27
  "35f92773fd3dc7790e3babfa00efe32545d6eec5ea4387f3ddd3de9ebacd7b76": "\u239e", // ⎞ EuclidSymbol "ö": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "19362b098f1163ed973037bd08d9f36b6594ef895ecba797ce9c18802676eccc": "\u239f", // ⎟ EuclidSymbol "÷": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "5317f63b369901845ba39ff3a43981c57493a38ba2b93d68014f5f0d8752203e": "\u23a0", // ⎠ EuclidSymbol "ø": 9231_w21_ms_42 PDF p9; shape confirmed by the owner 2026-12-27
  "b1b006d5a1c2fef01d82de4e031567640020d24fe9238f5e9cfb4620201d4618": "\u23a4", // ⎤ EuclidSymbol "ù": 9709_m22_ms_32 PDF p12; shape confirmed by the owner 2026-12-27
  "014f6306fb0275cf8a5318bcc3601bfb7d3aa67cefbb39ebeca025f11fa662be": "\u23a5", // ⎥ EuclidSymbol "ú": 9709_m22_ms_32 PDF p12; shape confirmed by the owner 2026-12-27
  "ba7671da48980811a21ae2ca67ab39a8ec354c4b14ac3072cf9551a0cd576698": "\u23a6", // ⎦ EuclidSymbol "û": 9709_m22_ms_32 PDF p12; shape confirmed by the owner 2026-12-27
  "10b6b3ab39d5cef4a615089d45ea4030ca5f814ada8a26e5cc412b4357aab485": "\u0307", // dot (combining dot above) CambriaMath "ሶ": 0580_w24_ms_22 PDF p6; shape confirmed by the owner 2026-12-27
  "637956639e317a625a3906bdf6deb64232fa78c053863009644b168790db8211": "z", // z AllAndNone "ᴢ": 9231_w25_qp_22 PDF p3; shape confirmed by the owner 2026-12-27
  "ae2cf84a5bb4754cbce15e94b1de6cd455ad73945742607e678a0f172584d6a3": "\u23af", // ⎯ SymbolMT U+23AF: 9701_s25_ms_44 PDF p7; awaiting the owner's confirmation
  "43527f6ff9ce36db8182d2205dfc625cff1ff4743c0996eac65d6cdf24306e0c": "\u221a", // √ MathematicalPi-Three U+E021: 0625_w22_qp_53 PDF p5; shape confirmed by the owner 2026-12-27
  "42fe7a85cea48de460df6fa9498f4aef7ac03821f115f916deeb7ad4791e5e59": "\u2130", // ℰ MathematicalPiLTStd-2 U+E025: 0580_w23_qp_21 PDF p7; shape confirmed by the owner 2026-12-27
  "631779f8ac0d35275f285d515a1e50fb105cd58cbd6cc054cf76c67ba72ed366": "(", // ( MathematicalPiLTStd-3 U+E031: 9702_w23_qp_42 PDF p15; shape confirmed by the owner 2026-12-27
  "81f667dd3fe203014dd72c6a64292514ac6fd5b12b9fa09d6148eddce5bcaaaa": ")", // ) MathematicalPiLTStd-3 U+E032: 9702_w23_qp_42 PDF p15; shape confirmed by the owner 2026-12-27
  "8fc86b62580a4e19dd27f0c888627bcbb4013f606f2f7055e1d0e4054f1b3081": "/", // / MathematicalPi-Three U+E040: 0625_w21_qp_53 PDF p7; shape confirmed by the owner 2026-12-27
  "e3665401d6fb2d2f0c9c9bf21f14250c4dc34df2a0aed1e5c13dfafe85e4232d": "\u2a7d", // ⩽ MathematicalPi-One U+E0F8: 9702_w21_qp_31 PDF p6; shape confirmed by the owner 2026-12-27
  "2aca6b867fab7ae0f65ec4b06113f07ad3f9b82b9ca576d285f62711976ffea6": "\u223c", // ∼ MTExtra U+F03A: 9231_s22_ms_21 PDF p12; shape confirmed by the owner 2026-12-27
  "615619560ec315d58cb14ecd0409943ff0c8b4d08bb56d2b329d509bfa54da26": "\u2130", // ℰ EuclidMathOne U+F045: 0580_w23_ms_22 PDF p5; shape confirmed by the owner 2026-12-27
  "a164e0c886b3e64fd0f78fd4e1e11e08834d6cd42d645f6a342bd809921264b7": "\u2229", // ∩ MTExtra U+F049: 0580_w20_ms_23 PDF p5; shape confirmed by the owner 2026-12-27
  "ada20889e179bcd8035304b62398d0bb0c6e4d76849dadd5f9c581958055c47d": "\u2026", // … MTExtra U+2026: 9231_s19_ms_11 PDF p6; shape confirmed by the owner 2026-12-27
  "ec3d7804df16ad8a0e4396b7f221b577d4c91b0ccdb324a753ee4a4eac3a19c6": "\u2026", // … EuclidExtra U+F04B: 9231_s20_ms_23 PDF p8; shape confirmed by the owner 2026-12-27
  "8a892084556be0e8d9a3a9f3b6a2483b02b2a0aff9ae8b5fcf3c6757d2d13688": "\u22ef", // ⋯ MTExtra U+F04C: 9231_s21_ms_21 PDF p7; shape confirmed by the owner 2026-12-27
  "15db9c04a5e062ae31c1402143446857548965c692d2acf5ef8b8ccfea533276": "\u22ee", // ⋮ MTExtra U+F04D: 9231_s22_ms_13 PDF p12; shape confirmed by the owner 2026-12-27
  "da1a269f3f7b9724ccd3bad31db418604bdc76f4e81e193f2bfdc0389cd63f4b": "\u2115", // ℕ EuclidMathTwo U+F04E: 9709_w20_ms_51 PDF p13; shape confirmed by the owner 2026-12-27
  "18ab7bfdec11eaf3d4fbfe043ef4848c8d77d16f4070a7494c502d71a0112ad4": "\u22c5", // ⋅ MTExtra U+F067: 9231_s20_ms_11 PDF p12; shape confirmed by the owner 2026-12-27
  "06148afebb7d61fd458e0d7fa6b779724927ee852ba0407d1cbb253c50407227": "\u2213", // ∓ MTExtra U+F06D: 9709_s22_ms_42 PDF p7; shape confirmed by the owner 2026-12-27
  "5cf1b18ca2a9344b35e604178aa428c0701fd405b450103e66c1c4ba36099963": "\u25b3", // △ Wingdings3 U+F072: 0580_w24_ms_42 PDF p8; shape confirmed by the owner 2026-12-27
  "018a1ece2a2a9e2787f8a5b0853b2c77593f858e3fd606e7039d9fb0e140de4f": "\u2a7e", // ⩾ EuclidMathTwo U+F085: 0606_s22_ms_13 PDF p7; shape confirmed by the owner 2026-12-27
  "1ab1eedb7b5eba726bc4f3ec4afba7c5bdb1d4a1bd86e060447aa9b272270c18": "\u211d", // ℝ MTExtra U+F0A1: 0606_m22_ms_12 PDF p8; shape confirmed by the owner 2026-12-27
  "c6e6d8dbbb2a65b00043d096e526e0042077aeb85821166f69e9164340edb7d5": "\u00b1", // ± EuclidSymbol U+F0B1: 9709_m22_ms_12 PDF p12; shape confirmed by the owner 2026-12-27
  "87aa93a8b850dfe4a97c13b8954ee666937fe004892f50289fba2017080db293": "\u00d7", // × Wingdings2 U+F0CE: 0607_s24_ms_53 PDF p4; shape confirmed by the owner 2026-12-27
  "3cf83454efc038384b104ac86f2811d7fcf7ffd627d4916f7bcd162949edfcfb": "|", // | Symbol U+F8E6: 9231_s19_ms_21 PDF p16; shape confirmed by the owner 2026-12-27
  "7260645128fcd585f386126a19c179f82b367d692d741ab6b5a6ec31685aa1b9": "\u02d9", // ˙ MTExtra U+F026: 9231_s20_ms_23 PDF p9; shape confirmed by the owner 2026-12-27
  "9398f7b8203b100410bce25fea5971c72c58fbb4f3d02eef428749229ddee2c8": "\u2026", // … NewMathSymb no text: 9709_w19_qp_22 PDF p5; shape confirmed by the owner 2026-12-27
  "beb5cffb827c1b865502fe74ca8ff22df2c543188227489712d0b73ebcde6098": "(", // ( NewMathExtn no text: 9709_s21_qp_33 PDF p5; shape confirmed by the owner 2026-12-27
  "f615da25987a6a6d8a97418242a35e3e54c8305a5cbd617f37a300567839410f": ")", // ) NewMathExtn no text: 9709_s21_qp_33 PDF p5; shape confirmed by the owner 2026-12-27
  "6b5897d517998ee0093c319a67465339a1c87cf857e6d6a1cb1dc50df019e691": "\u2229", // ∩ NewMathSymb no text: 9709_w20_qp_52 PDF p9; shape confirmed by the owner 2026-12-27
  "2cb1f2da26b7829710ed5ec52e4af8b3ec5f17461b2de5bc9f9c7f9d9b2f07f9": "\u2192", // → NewMathSymb no text: 9709_s21_qp_33 PDF p14; shape confirmed by the owner 2026-12-27
  // The number sets of Word's converted subsets in the 0607 papers of 2009 to
  // 2011, printed under the codes "w", "k" and "o" ("x ∈ w"). Rendered and
  // compared by Claude on 2026-12-26; awaiting the owner's confirmation.
  "4957fc2303ad3f3845dac410b6cff2980da29efb01e134abed049f4c7718bd8d": "\u2124", // ℤ TT26B7o00 "w": 0607_s10_qp_4 PDF p5 (also s09 P2, s11 P32)
  "4436f9f5ba53607fe90c09fbb699668658b2ad5e478fe51e2ad74372095bdab2": "\u2115", // ℕ TTEB4o00 "k": 0607_s11_qp_22 PDF p4 (also s09 P4)
  "22c643531760919e5108363ae0e5595903084d7204f38222342472bfb29a77ef": "\u211d", // ℝ TT13B7o00 "o": 0607_s11_qp_42 PDF p9 (also s09 P2, P4)
  "ae4297e18b80df501fbddfa5879c392f0bdcc01aed20d46b6e49cba532b8705b": "\u2192", // → Wingdings3 no text (a composite glyph): 0606_s10_qp_12 PDF p3 (the arrow over OA); confirmed by the owner on 2026-12-27
  "4d73da6dc7acb2b8ccd558fb0c41492d5a6265fafecba5446aab592af7cfc41a": "\u221a", // √ NewMathExtn no text: 9709_w22_qp_31 PDF p10; awaiting the owner's confirmation
  "12d94d9b5cd21feb4d53f7fcf77e25da41b3c23e1b20b273c96032fd4d19cc39": "\u221a", // √ NewMathExtn no text: 9231_w19_qp_23 PDF p11; shape confirmed by the owner 2026-12-27
  // Older Cambridge papers (2004–2018): the pi fonts of their typesetter
  // (MathematicalPi-One to -Six, MathPiLogic, MathPiOpen, MathBest, glyph
  // names "H11032" or none; "!" printed for +, "0" for −)
  // carry no Unicode, and the relation signs of the Word-made 0580/0607
  // papers sit in unnamed TrueType subsets under Latin codes ("Y" for ⩽, "["
  // for ⩾, "I" for <). Found in a census of the glyphs of 101 papers of
  // 2004–2018; each was rendered once and compared by Claude on 2026-12-25,
  // at the paper and page given; awaiting the owner's confirmation.
  "201717132218fe301999c808fb6afb097a9ed44dde66421c583703df6671ec9e": "\u2a7d", // ⩽ TT…o00 "Y": 0580_w10_qp_43 PDF p10 (−4 ⩽ x ⩽ 3), 0580_w08_qp_01 PDF p16; eight papers of 2008–2014; shape confirmed by the owner 2026-12-26
  "33c234a97bf63e03398021060f762efe6e112cb597ae9a71da8feee93d0e28cf": "\u2a7e", // ⩾ TT…o00 "[": 0580_s11_qp_23 PDF p6 (y ⩾ 1, y ⩾ x + 4), 0580_s12_qp_21 PDF p7; shape confirmed by the owner 2026-12-26
  "68c19353d1ac09c31c2801f7f71d5453e26ca8a029b1fdad8190e2972dcb8231": "<", // < TT…o00 "I": 0580_w08_qp_01 PDF p16 (… ⩽ L < …), 0607_s14_qp_43 PDF p17, 0607_w13_qp_1 PDF p3; shape confirmed by the owner 2026-12-26
  "1281b8b4918f84dae112e25525ba1a5007054c21f0fdbd5b9e05f3def9354f0c": "\u2032", // ′ MathematicalPi-One "H11032": 0606_s10_qp_22 PDF p3 (A ∪ (B ∩ C′)); four 0606 papers of 2008–2012; shape confirmed by the owner 2026-12-26
  "21dda34fbc5dbaab21fc9edfc2fca4576e59d5c2985abf26574c2a3dad5e8d41": "\u2033", // ″ MathematicalPi-One "H11033": 0606_s12_qp_21 PDF p9 (f″(x) = 0); shape confirmed by the owner 2026-12-26
  "815dc89ac01226b37d4a70d6769ffb5a5d5d6e215bed7417d3806f54d175582a": ">", // > MathematicalPi-One "H11022": 0606_w10_qp_21 PDF p6 (for x > 1), 0606_s12_qp_21; shape confirmed by the owner 2026-12-26
  "0d36c834f826f30452e7181b22aeca18b7e50cfc9e1b896e4d1061d7a254001f": "\u2229", // ∩ MathematicalPi-Four, private code: 0606_w09_qp_1 PDF p4 (the set A ∩ B); confirmed by the owner on 2026-12-27
  "ee4adefb92c1d49714399ad311fc0bd11dc25ae98882cf95f02b4ba03709230e": "<", // < MathematicalPi-One, private code: 0606_w09_qp_1 PDF p5 (0° < x < 360°); confirmed by the owner on 2026-12-27
  "a343cf3e73a50a80d8c63e87255b0d41fe007ae50174a4028c2ce5f17cc3c540": "\u00d7", // × MathematicalPi-One, private code: 0606_w09_qp_2 PDF p5 (1½ × (the area of …)); confirmed by the owner on 2026-12-27
  "e9638df668ec8d8da21d0547471b59bfcc06d5283063bf2d33cc5b66f60be6af": "\u222b", // ∫ MathematicalPi-Three, private code: 0606_w09_qp_2 PDF p3 (Hence evaluate); confirmed by the owner on 2026-12-27
  "533eca12848da50295c2abcb8521e6ce4cd1224e704fa410aa8002f858167b5d": "\u211d", // ℝ MTExtraTiger U+F0A1: IB Mathematics HL Paper 1 TZ1 May 2019, PDF p3; confirmed by the owner on 2026-12-27
  "f20db61e755d050e186ee52a2fbc14eee5d52f5aa989606291fc75d3f19047fa": "\u2124", // ℤ MT-Extra U+F0A2: IB Maths Analysis HL Paper 1 TZ1 May 2021, PDF p9; confirmed by the owner on 2026-12-27
  "2250eb5be0a6890b0731683a00ecaded438c692e3381e7b8d7513e441217113e": "\u2124", // ℤ MTExtraTiger U+F0A2: IB Mathematics HL Paper 1 TZ1 May 2019, PDF p13; confirmed by the owner on 2026-12-27
  "beb4adf96307c3be58fec6d672fe9b90bac20774c70891e431f9aa5031f8d7cc": "\u2102", // ℂ MT-Extra U+F0A3: IB Maths Analysis HL Paper 1 TZ1 May 2021, PDF p9; confirmed by the owner on 2026-12-27
  "36d387cb6e85ea57ee56ffafb8d32aa98c6d2937b50f03a1a02258fd59143d85": "\u211a", // ℚ MT-Extra U+F0A4: IB Maths Analysis HL Paper 1 TZ1 May 2021, PDF p13; confirmed by the owner on 2026-12-27
  "3213c3227b0107c6c2249760c540569212feb3a86920b3420155b651bcb6c4da": "\u2115", // ℕ MT-Extra U+F0A5: IB Maths Analysis HL Paper 1 TZ1 May 2025, PDF p15; confirmed by the owner on 2026-12-27
  "458dec75ec1cf2aab6ae979bce94783017ac358b53bd1777fb01639c73afe98b": "\u2115", // ℕ MTExtraTiger U+F0A5: IB Further Mathematics HL Paper 1 November 2020 Q9, PDF p6; confirmed by the owner on 2026-12-27
  "8be8df1219b12b040603ce568e6c33cb4253e86b7ebef0e611fc9b0030a0df11": "\u03c0", // π TimesNewRomanPSMT no text: IB Mathematics HL Paper 1 TZ1 May 2019, PDF p13; confirmed by the owner on 2026-12-27
  "97d78b61e28ebaa7800f7402cc25d745ef9d206c61d15373c92dd7856af05c64": "\u211d", // ℝ MathematicalPi-Six "H11938": 0606_s10_qp_22 PDF p6 (for x ∈ ℝ), 0606_w08_qp_1; shape confirmed by the owner 2026-12-26
  "356d40bd284a73c0be69e23c07fbcf66cc4b6f49b772574d8784b7dabb553c37": "\u211d", // ℝ MathPiOpen "chr82": 0606_w04_qp_1 PDF p4 (for x ∈ ℝ); shape confirmed by the owner 2026-12-26
  "b6666857459133fc5aef81231a66bb7e6b1fe92ed9c6e101738b0d28c9a60e07": "\u21a6", // ↦ MathematicalPi-Two "H21739": 0606_s12_qp_21 PDF p14 (f : x ↦ 2x² − 20x + 37); shape confirmed by the owner 2026-12-26
  "ed012d26db90c0b434d06177051978bfb97a3932c6b96e9fbbd2b656227465fd": "\u21a6", // ↦ MTExtra U+F061: 0606_w04_qp_2 PDF p4 (f: x ↦ |x² − 8x + 7|); shape confirmed by the owner 2026-12-26
  "59bc69e50caab80487f6be71393ae2da7fb6c7fc05f86837cb0470854742dba5": "|", // | (modulus bar) MathematicalPi-Three "H20919": 0606_w04_qp_2 PDF p4 (|x² − 8x + 7|); shape confirmed by the owner 2026-12-26
  "9cd738480b8da9e26686c41099b9c583c1368a4d931198c9bb6fece1c9b1e757": "|", // | (tall modulus bar) MathematicalPi-Three "H20904": 0606_w10_qp_21 PDF p3 (|2x + 10| = 7); shape confirmed by the owner 2026-12-26
  "fc4b0e4e3d7e1a93d9d9c7e3e1541a37d200e157993aa678169cf73ace26481e": "|", // | (modulus bar) MathematicalPi-Three "ì": 0580_s14_qp_43 PDF p8 (|AB|); shape confirmed by the owner 2026-12-26
  "5e1e4a2068a25f3235231e31e9df303b64c29cacf7f9eaadfb6d65b71094e2ce": "(", // ( (tall) MathematicalPi-Three "H20920": 0606_s10_qp_22 PDF p5 ((x² + 2/x)⁹); shape confirmed by the owner 2026-12-26 (whole expression card)
  "503657c72dd204b7f97ea07a35ea3d91adec3699a216138ede6eba48780fd17b": ")", // ) (tall) MathematicalPi-Three "H20921": 0606_s10_qp_22 PDF p5; shape confirmed by the owner 2026-12-26 (whole expression card)
  "dc00ede78795a37059ff44b7dadc0484accaf4d2aacdb14ee8401860efefa815": "\u222b", // ∫ MathBest "chr99": 0606_w04_qp_1 PDF p4 (∫ x ln x dx); shape confirmed by the owner 2026-12-26
  "24f572737df868eeba30b4fa73ebfea1999fe7affdf877cccd69547b9c373d32": "\u222b", // ∫ MathematicalPi-Three "H20885": 0606_s12_qp_21 PDF p6 (∫ x² ln x dx); shape confirmed by the owner 2026-12-26
  "9c421bcbe721be31089c0cdb0e3b3bee73b88c48d9fcb9ce23b0713cc8611883": "\u03b8", // θ MathematicalPi-One "H9258": 0606_w11_qp_22 PDF p9 (the angle θ in radians); shape confirmed by the owner 2026-12-26
  "d5792163593f829d02cce6c624ce4012f4a16a597ecadbcef9e6643ceaef20be": "\u03b8", // θ TimesNRGreekMT-Inclined "afii9835": 0625_s05_qp_5 PDF p2 (the temperature θ); shape confirmed by the owner 2026-12-26
  "765d12158a733564dec1b2dece0d5938b2562562a72c7e5758b881fb74ee70f8": "\u03b8", // θ TimesNewRomanPS-ItalicMT no text: 0606_s13_qp_13 PDF p10 (θ rad); shape confirmed by the owner 2026-12-26
  "1f5807623818270824854b8ae623c8c7546c869901ca59e13b33b27d13a3c52a": "\u03b8", // θ MMaGreek-Regular no text: 0606_w16_qp_11 PDF p10 (θ rad); shape confirmed by the owner 2026-12-26
  "715867258a782ae7a82b7983f5c144069465a723c0e1ebb1c39ee9a95e54bb72": "\u03f5", // ϵ (lunate: ϵ₀, and set for ∈ in "x ϵ ℝ") MathematicalPi-One "H9280": 9702_w05_qp_4 PDF p2, 0606_w08_qp_1 PDF p4; shape confirmed by the owner 2026-12-26
  "2d360a7fead490d33f386bf59eb7403e15c3e47d62ea13497495838d272692f5": "\u03bc", // μ (μ₀) MathematicalPi-One "H9262": 9702_w05_qp_4 PDF p2; shape confirmed by the owner 2026-12-26
  "cbb670542cfa3afc65fb49420c8a253d375ac8e38110a729cd233a747fd8b82e": "\u03c0", // π MathematicalPi-One "H9266": 9702_w05_qp_4 PDF p2 (4π × 10⁻⁷); shape confirmed by the owner 2026-12-26
  "af187963b90132a62d9e2b02662e777795e3d9bdfd0c30a5efbe85fd0e7fb557": "\u03b7", // η MathematicalPi-One "H9257": 9702_w05_qp_4 PDF p3 (F = Arηv); shape confirmed by the owner 2026-12-26
  "d4dd7d6cc47a1220bd1dc26cee8e15690a20c71b9df7df457089167fa3793bd0": "\u03c0", // π Symbol "c112": 9709_s08_qp_3 PDF p3 (½π on an axis); shape confirmed by the owner 2026-12-26
  "6d0678dc1f4ffafdb78f141a3c3a4501d2c06eef6506bc06151fded3e42cdf43": "\u0394", // Δ TimesNRDualGreekMT "afii9797": 9702_w15_qp_22 PDF p3 (W = pΔV); shape confirmed by the owner 2026-12-26
  "46edf2181669a5f9f8cc12bac89100798a11688068163d5e43026131145dbd42": "\u03a9", // Ω Symbol no text: 9702_s14_qp_41 PDF p22 (1.0 kΩ); shape confirmed by the owner 2026-12-26
  "0b8f0aa937f45e558245258bf2953fd6a5994c09beb3cfb95fe983356dcf78bf": "+", // + MathPiLogic "!": 0606_w04_qp_1 PDF p3 (i + 9j); shape confirmed by the owner 2026-12-26
  "32b7adc89151153137b99bf8f639beb48fc401c474cc384828703eaa228bf7b5": "\u2212", // − MathPiLogic "0": 0606_w04_qp_1 PDF p3 (5i − 3j); shape confirmed by the owner 2026-12-26
  "baaef668e3e362414d406344f78c74dc954b346206014dd1c1223b58f4544ea1": "=", // = MathPiLogic "#": 0606_w04_qp_1 PDF p3 (angle COD = 4/3 radians); shape confirmed by the owner 2026-12-26
  "b646bb91597ce34eef114a23f53628e1b7fb1cf42344bee86187e5916d24938c": "<", // < MathPiLogic "`": 0606_w04_qp_1 PDF p3 (0 < x < π); shape confirmed by the owner 2026-12-26
  "93fe8018a1b0b13f8f896e705b839e0a111e4f535c37c41094e36efa44af8c65": ">", // > MathPiLogic "p": 0606_w04_qp_1 PDF p4 (where x > 0); shape confirmed by the owner 2026-12-26
  "4ecf988a7011d987e1fabddfd6be138cdb076b414770dca687a936c175397890": "\u2208", // ∈ MathPiLogic "â": 0606_w04_qp_1 PDF p4 (for x ∈ ℝ); shape confirmed by the owner 2026-12-26
  "52218f861d3ce3ef84b8492092967ccaa8dc2a709f1284e6f6e4f9fabbbc0724": "\u2260", // ≠ (the stroke struck through "=", mupdf-evidence.js) MathPiLogic "C": 0606_w04_qp_1 PDF p4 (x ≠ 3); shape confirmed by the owner 2026-12-26 (whole expression card)
  "7e6de72d49f69b32d502885a5695eb3e07b2be5656adc03281d250401f7f2a19": "\u00d7", // × MathPiLogic "\"": 0606_w04_qp_1 PDF p5 (8 × 3ˣ⁻¹); shape confirmed by the owner 2026-12-26
  "bbc5bb4795ed31ef8a250fb388d9765eaec34ded60ceb81e3ae5da14ba9fa0c2": "\u21a6", // ↦ Dazbats-Arrows "√": 0606_w04_qp_1 PDF p4 (f : x ↦ (3x + 11)/(x − 3)); shape confirmed by the owner 2026-12-26
});

// The reviewed filled arrows above as outlines (pathFingerprint's commands,
// in fiftieths of the shape's height): glyph-identity.js reviewedArrow reads
// a drawing within a fiftieth of one, on a shaft of any length, upright or
// mirrored top to bottom, as that entry. These are the shapes of
// "path:d32b…" (Cambridge 9702 s25 Paper 22 Q7(b)(ii), PDF p17) and
// "path:42b5…" (the filled "→" of 0654 m25 Paper 22), not new readings.
export const drawnArrows = Object.freeze([
  { key: "path:d32baccc66bdfb1f618ec3425a8dbe7fc1ca137d9d1a31c6919e0f5c2251d5f4",
    outline: [["M",73,27],["L",0,27],["L",0,23],["L",73,23],["C",69,17,65,13,64,11],["C",62,8,60,4,58,0],["L",62,0],["C",66,5,71,9,76,14],["C",82,19,86,22,89,24],["L",89,26],["C",85,29,80,32,75,37],["C",70,41,66,45,62,50],["L",58,50],["C",60,46,62,42,64,39],["C",66,36,69,32,73,27],["Z"]] },
  { key: "path:42b5d369c04f46a11d15a4bb72b2067b705ff7ff740ba55f453ae1460b42d6c9",
    outline: [["M",73,23],["L",0,23],["L",0,27],["L",73,27],["C",69,33,66,37,64,39],["C",62,42,60,46,59,50],["L",62,50],["C",66,45,71,41,76,36],["C",82,31,86,28,90,26],["L",90,24],["C",85,21,81,18,76,13],["C",71,9,66,5,62,0],["L",59,0],["C",60,4,62,8,64,11],["C",66,14,69,18,73,23]] },
]);

// Letters, digits and signs of an equation object converted to curves ("ΔH⦵f",
// "E⦵cell", "σ", "π"), as outlines of a fiftieth of their height. The same
// letter rounds up to 1.5 fiftieths differently at each place it is set; the
// nearest other shape of the same commands is 34 away. An "o" crossed by its own
// bar is the ring of ⦵ (glyph-identity.js). From 64 Cambridge 9701 papers,
// 2018-2025. Rendered and compared by Claude on 2026-12-27; awaiting the
// owner's confirmation.
export const drawnShapes = Object.freeze([
  { text: "1", key: "path:174c40e2a84ffbf67533979660a5db674648587504117f3a4b86efd508a306ad", // 1: 9701_s21_qp_11 PDF p3
    outline: [["M",18,0],["L",12,0],["L",12,39],["C",11,38,9,36,6,35],["C",4,33,2,32,0,32],["L",0,38],["C",3,39,6,41,9,43],["C",12,46,13,48,14,50],["L",18,50],["L",18,0]] },
  { text: "2", key: "path:949401f10ca5ffd365203d2e03bc4598204fd7188a01846ae5041f3b6a6416db", // 2: 9701_s21_qp_11 PDF p3
    outline: [["M",33,6],["L",33,0],["L",0,0],["C",0,1,0,3,1,4],["C",2,6,3,9,5,11],["C",7,13,9,16,13,18],["C",18,23,22,26,24,29],["C",26,32,27,34,27,36],["C",27,39,26,41,24,42],["C",22,44,20,45,17,45],["C",14,45,12,44,10,42],["C",8,41,8,38,7,35],["L",1,36],["C",2,40,3,44,6,46],["C",9,49,13,50,17,50],["C",22,50,26,49,29,46],["C",32,43,33,40,33,36],["C",33,34,33,32,32,30],["C",31,28,30,26,28,24],["C",26,22,23,19,18,15],["C",15,12,12,10,11,9],["C",10,8,9,7,9,6],["L",33,6]] },
  { text: "3", key: "path:a414feb4d8f02129c5918090a789af82d74637f51617d256a339769efc2d7bf8", // 3: 9701_s21_qp_11 PDF p3
    outline: [["M",0,14],["L",6,15],["C",7,11,8,9,10,7],["C",11,6,13,5,16,5],["C",18,5,21,6,23,8],["C",25,10,26,12,26,15],["C",26,18,25,20,23,22],["C",21,24,19,25,16,25],["C",15,25,14,24,12,24],["L",13,29],["C",13,29,13,29,13,29],["C",16,29,18,30,20,31],["C",22,33,23,35,23,37],["C",23,40,23,41,21,43],["C",20,44,18,45,15,45],["C",13,45,11,44,10,43],["C",8,41,7,39,7,36],["L",1,37],["C",1,41,3,44,6,47],["C",8,49,11,50,15,50],["C",18,50,20,49,23,48],["C",25,47,27,46,28,44],["C",29,42,30,40,30,37],["C",30,35,29,33,28,32],["C",27,30,25,28,23,27],["C",26,27,28,25,30,23],["C",31,21,32,18,32,15],["C",32,11,31,7,27,4],["C",24,1,20,0,16,0],["C",11,0,8,1,5,4],["C",2,6,0,10,0,14]] },
  { text: "E", key: "path:b26413f8c53ac9ea8773f470679e4f03a7353b8189aff3889a9d8b623849029b", // E: 9701_s19_qp_41 PDF p4
    outline: [["M",10,50],["L",0,0],["L",38,0],["L",39,6],["L",8,6],["L",11,23],["L",40,23],["L",41,29],["L",13,29],["L",16,44],["L",45,44],["L",47,50],["Z"]] },
  { text: "H", key: "path:b25d8e216debaa77795bd6740ac7039b5078a665f96d477c76cad11fca8b09be", // H: 9701_s19_qp_11 PDF p7
    outline: [["M",0,0],["L",11,50],["L",17,50],["L",13,29],["L",39,29],["L",44,50],["L",51,50],["L",40,0],["L",33,0],["L",38,24],["L",12,24],["L",7,0],["L",0,0]] },
  { text: "H", key: "path:564f41e8eb78bf8e8a28448470710ff72a2f1ced01be3ccbf9e12ad0870400a5", // H: 9701_s19_qp_41 PDF p7
    outline: [["M",43,50],["L",39,29],["L",13,29],["L",17,50],["L",10,50],["L",0,0],["L",7,0],["L",12,24],["L",38,24],["L",33,0],["L",39,0],["L",50,50],["Z"]] },
  { text: "a", key: "path:a2f13d508b8ff6abace6465bd83c121d34520ee2e9e049d4c74c64789f1a44e1", // a: 9701_s19_qp_41 PDF p11
    outline: [["M",33,25],["C",30,24,26,23,20,22],["C",17,22,14,21,13,20],["C",12,20,11,19,10,18],["C",9,17,9,15,9,14],["C",9,12,9,10,11,9],["C",13,7,15,6,18,6],["C",21,6,24,7,27,8],["C",29,10,31,12,32,14],["C",33,16,33,19,33,22],["Z"],["M",34,7],["C",31,4,28,3,25,2],["C",23,1,20,0,16,0],["C",11,0,7,1,4,4],["C",1,6,0,10,0,14],["C",0,16,1,18,2,20],["C",3,22,4,24,6,25],["C",8,26,9,27,12,27],["C",13,28,16,28,19,29],["C",25,29,30,30,33,31],["C",33,33,33,33,33,34],["C",33,37,33,39,31,41],["C",29,42,26,43,22,43],["C",18,43,15,43,13,41],["C",12,40,10,38,9,34],["L",1,35],["C",2,39,3,41,5,43],["C",7,46,9,47,12,48],["C",15,49,19,50,23,50],["C",27,50,30,50,33,49],["C",35,48,37,46,39,45],["C",40,43,41,42,41,39],["C",41,38,41,36,41,32],["L",41,21],["C",41,14,42,9,42,7],["C",42,5,43,3,44,1],["L",36,1],["C",35,3,34,5,34,7]] },
  { text: "c", key: "path:e032215346b6c77fbb44806ada0e191e5ca6ca7022078bb5e3727d6ff4e23479", // c: 9701_s19_qp_41 PDF p4
    outline: [["M",34,19],["L",42,18],["C",41,12,39,8,35,5],["C",31,2,27,0,22,0],["C",15,0,10,2,6,6],["C",2,11,0,17,0,25],["C",0,30,1,35,3,38],["C",4,42,7,45,10,47],["C",14,49,18,50,22,50],["C",27,50,31,49,35,46],["C",38,43,40,40,41,35],["L",33,34],["C",32,37,31,39,29,41],["C",27,43,25,43,22,43],["C",18,43,15,42,12,39],["C",10,36,8,31,8,25],["C",8,19,10,14,12,11],["C",14,8,18,7,22,7],["C",25,7,28,8,30,10],["C",32,12,33,15,34,19]] },
  { text: "d", key: "path:eb8d5223220a3bddb281e5fc63ba9e6762da515ef225b8c5ab9d941889f2ae4b", // d: 9701_w22_qp_41 PDF p2
    outline: [["M",6,19],["C",6,14,7,11,9,8],["C",11,6,13,5,16,5],["C",19,5,21,6,23,8],["C",24,10,25,14,25,18],["C",25,23,24,27,23,29],["C",21,31,18,32,16,32],["C",13,32,11,31,9,29],["C",7,27,6,23,6,19],["M",25,1],["L",25,5],["C",23,2,20,0,15,0],["C",12,0,10,1,7,2],["C",5,4,3,6,2,9],["C",1,12,0,15,0,19],["C",0,22,1,25,2,28],["C",3,31,5,33,7,35],["C",9,36,12,37,15,37],["C",17,37,19,37,21,36],["C",22,35,24,34,25,32],["L",25,50],["L",31,50],["L",31,1],["Z"]] },
  { text: "e", key: "path:c2feeafc8c732a980d163f2fcb593b05aa3f2133d110f988df92fc4547b1ec0e", // e: 9701_s19_qp_41 PDF p4
    outline: [["M",9,30],["L",36,30],["C",35,34,34,37,32,39],["C",30,42,27,43,22,43],["C",19,43,16,42,13,40],["C",11,37,9,34,9,30],["M",35,16],["L",44,15],["C",43,11,40,7,36,4],["C",33,1,28,0,23,0],["C",16,0,10,2,6,6],["C",2,11,0,17,0,25],["C",0,33,2,39,6,43],["C",10,48,16,50,22,50],["C",29,50,34,48,38,43],["C",42,39,44,33,44,25],["C",44,25,44,24,44,23],["L",8,23],["C",9,18,10,14,13,11],["C",16,8,19,7,23,7],["C",26,7,28,7,30,9],["C",33,11,34,13,35,16]] },
  { text: "e", key: "path:85773eb61650606cf12c563a40445a0eb0eea1737c0977e38d74569821d04e28", // e: 9701_w23_qp_11 PDF p4
    outline: [["M",41,19],["L",42,18],["C",38,6,31,0,20,0],["C",8,0,0,9,0,24],["C",0,39,9,50,22,50],["C",29,50,33,47,37,43],["C",39,40,40,36,40,31],["L",8,31],["C",8,22,9,18,13,13],["C",16,9,19,7,24,7],["C",31,7,36,11,41,19],["Z"],["M",8,34],["L",30,34],["C",28,43,26,46,19,46],["C",13,46,9,42,8,34]] },
  { text: "f", key: "path:87cc8b0e6ffda277f0c00a9d4c78bb4199725225c724d508b4fad663a7ce9bec", // f: 9701_s19_qp_11 PDF p7
    outline: [["M",5,0],["L",5,31],["L",0,31],["L",0,36],["L",5,36],["L",5,39],["C",5,42,6,44,6,45],["C",7,46,8,48,9,49],["C",11,50,13,50,15,50],["C",17,50,19,50,21,49],["L",20,44],["C",19,44,18,44,17,44],["C",15,44,13,44,13,43],["C",12,43,12,41,12,39],["L",12,36],["L",19,36],["L",19,31],["L",12,31],["L",12,0],["L",5,0]] },
  { text: "f", key: "path:1bbc61fa8627ea44225a9916c2c8fe9cb552a16b4e17f73a89e44a5c9142ef36", // f: 9701_s22_qp_41 PDF p3
    outline: [["M",5,0],["L",5,31],["L",0,31],["L",0,36],["L",5,36],["L",5,39],["C",5,42,6,44,6,45],["C",7,46,8,48,9,49],["C",10,50,13,50,15,50],["C",17,50,19,50,21,49],["L",20,44],["C",19,44,17,44,16,44],["C",15,44,13,44,12,43],["C",12,43,11,41,11,39],["L",11,36],["L",18,36],["L",18,31],["L",11,31],["L",11,0],["Z"]] },
  { text: "h", key: "path:8089c348b28f2e070c32ac984ef2bdfee96acc040013da4b60bda7c34957dcff", // h: 9701_w22_qp_41 PDF p2
    outline: [["M",0,0],["L",0,50],["L",6,50],["L",6,32],["C",9,35,13,37,17,37],["C",20,37,22,37,24,35],["C",26,34,27,33,28,31],["C",29,29,30,27,30,23],["L",30,0],["L",23,0],["L",23,23],["C",23,26,23,28,21,30],["C",20,31,18,32,16,32],["C",14,32,12,31,11,30],["C",9,29,8,28,7,27],["C",6,25,6,23,6,20],["L",6,0],["Z"]] },
  { text: "i", key: "path:3c6d1bb05ae1c31a805164b783270c27a9d46fcb94151eed6a32b1f01724779f", // i: 9701_w22_qp_11 PDF p3
    outline: [["M",0,36],["L",6,36],["L",6,0],["L",0,0],["Z"],["M",0,50],["L",6,50],["L",6,43],["L",0,43],["Z"]] },
  { text: "n", key: "path:a2361e5f95cef51ac714a918322741bdfa091c5262a860b7621b7b55bdb2802c", // n: 9701_w22_qp_11 PDF p3
    outline: [["M",0,0],["L",0,49],["L",7,49],["L",7,42],["C",11,47,16,50,23,50],["C",26,50,29,49,31,48],["C",34,47,35,46,37,44],["C",38,43,39,40,39,38],["C",40,37,40,34,40,30],["L",40,0],["L",31,0],["L",31,30],["C",31,33,31,36,31,37],["C",30,39,29,40,27,41],["C",25,42,24,43,21,43],["C",18,43,15,42,12,39],["C",10,37,8,33,8,27],["L",8,0],["L",0,0]] },
  { text: "o", key: "path:1269fc9f36da659dbd1028874a89d951ba23d4ab560b856322df5500b9851aac", // o: 9701_s19_qp_41 PDF p4
    outline: [["M",8,25],["C",8,19,10,14,12,11],["C",15,8,18,7,22,7],["C",26,7,30,8,32,11],["C",35,14,36,19,36,25],["C",36,31,35,36,32,39],["C",30,42,26,43,22,43],["C",18,43,15,42,12,39],["C",10,36,8,31,8,25],["M",0,25],["C",0,34,2,40,7,45],["C",11,48,17,50,22,50],["C",29,50,34,48,39,44],["C",43,39,45,33,45,26],["C",45,20,44,15,42,11],["C",40,8,38,5,34,3],["C",30,1,27,0,22,0],["C",16,0,10,2,6,6],["C",2,11,0,17,0,25]] },
  { text: "o", key: "path:03d2da28accd91ef7071cd17047f09162f6667f49c29631e2a971705e24f3163", // o: 9701_s19_qp_11 PDF p7
    outline: [["M",8,25],["C",8,19,10,14,13,11],["C",15,8,19,7,23,7],["C",27,7,30,8,33,11],["C",36,14,37,19,37,25],["C",37,31,36,36,33,39],["C",30,42,27,43,23,43],["C",19,43,15,42,13,39],["C",10,36,8,31,8,25],["Z"],["M",0,25],["C",0,34,3,40,8,45],["C",12,48,17,50,23,50],["C",30,50,35,48,39,44],["C",44,39,46,33,46,26],["C",46,20,45,15,43,11],["C",41,8,38,5,35,3],["C",31,1,27,0,23,0],["C",16,0,11,2,6,6],["C",2,11,0,17,0,25]] },
  { text: "o", key: "path:e03d97cc26dea1cde28bb7c50f124449272e4bdbb9a8364d2c710eecbfdb6bdd", // o: 9701_s18_qp_11 PDF p12
    outline: [["M",0,25],["C",0,34,2,40,7,45],["C",11,48,16,50,22,50],["C",29,50,34,48,38,44],["C",42,39,44,33,44,26],["C",44,20,43,15,42,11],["C",40,8,37,5,34,3],["C",30,1,26,0,22,0],["C",16,0,10,2,6,6],["C",2,11,0,17,0,25],["Z"],["M",8,25],["C",8,19,10,14,12,11],["C",15,8,18,7,22,7],["C",26,7,29,8,32,11],["C",35,14,36,19,36,25],["C",36,31,35,36,32,39],["C",29,42,26,43,22,43],["C",18,43,15,42,12,39],["C",10,36,8,31,8,25]] },
  { text: "p", key: "path:e6ba80516b3b200aef27125b4e3b09fae14332532ca4ce96a9d045e87cfd012f", // p: 9701_s19_qp_41 PDF p11
    outline: [["M",5,31],["C",5,27,6,23,8,21],["C",10,19,12,18,15,18],["C",18,18,20,19,22,21],["C",24,23,25,27,25,32],["C",25,36,24,40,22,42],["C",20,44,18,45,15,45],["C",13,45,10,44,8,42],["C",6,39,5,36,5,31],["M",0,0],["L",0,49],["L",5,49],["L",5,45],["C",7,46,8,48,10,49],["C",12,50,13,50,16,50],["C",19,50,22,49,24,48],["C",26,46,28,44,29,41],["C",30,38,31,35,31,32],["C",31,28,30,25,29,22],["C",28,19,26,17,23,15],["C",21,14,18,13,15,13],["C",13,13,12,13,10,14],["C",8,15,7,16,6,17],["L",6,0],["Z"]] },
  { text: "r", key: "path:d657787cfe5ac6282238bed9f92d4cf73892cc2d5c5867f98ac8033f2893407a", // r: 9701_w23_qp_11 PDF p4
    outline: [["M",17,50],["L",17,40],["C",22,48,25,50,30,50],["C",34,50,36,48,36,44],["C",36,41,34,39,32,39],["C",30,39,29,40,27,42],["C",26,43,25,43,24,43],["C",21,43,17,38,17,34],["L",17,10],["C",17,4,19,2,26,2],["L",26,0],["L",0,0],["L",0,2],["C",7,3,8,4,8,9],["L",8,36],["C",8,41,7,43,4,43],["C",3,43,2,43,0,42],["L",0,44],["C",7,46,11,48,16,50]] },
  { text: "r", key: "path:fd30b45d3d530bde8f23444b6f5ced6b1231bdab1ffc15059682186dd5d3ff57", // r: 9701_s19_qp_41 PDF p7
    outline: [["M",0,0],["L",0,49],["L",7,49],["L",7,41],["C",9,45,11,47,13,48],["C",14,49,16,50,18,50],["C",21,50,24,49,27,47],["L",24,40],["C",22,41,20,41,18,41],["C",16,41,14,41,13,40],["C",11,39,10,37,10,35],["C",9,32,8,29,8,26],["L",8,0],["Z"]] },
  { text: "s", key: "path:a8be149b5dfb45c21db75ad5ebe22212426b9d6015978d141d80b110c323736c", // s: 9701_w22_qp_41 PDF p2
    outline: [["M",0,15],["L",8,17],["C",8,13,10,11,12,9],["C",14,8,17,7,20,7],["C",24,7,27,7,29,9],["C",30,10,31,12,31,14],["C",31,16,31,18,29,19],["C",28,19,25,20,21,21],["C",15,23,11,24,8,25],["C",6,26,4,28,3,30],["C",2,32,1,34,1,36],["C",1,38,2,40,3,42],["C",4,44,5,45,7,47],["C",8,48,10,48,12,49],["C",14,50,16,50,19,50],["C",23,50,26,49,29,48],["C",32,47,34,46,35,44],["C",36,42,37,40,38,37],["L",30,36],["C",30,38,29,40,27,41],["C",25,43,23,43,20,43],["C",16,43,13,43,12,41],["C",10,40,9,39,9,37],["C",9,36,10,35,10,34],["C",11,33,12,33,13,32],["C",14,32,16,31,20,30],["C",26,29,30,27,32,26],["C",35,25,37,24,38,22],["C",39,20,40,18,40,15],["C",40,12,39,10,37,8],["C",36,5,34,3,31,2],["C",28,1,24,0,20,0],["C",14,0,10,1,6,4],["C",3,6,1,10,0,15]] },
  { text: "t", key: "path:18dc98ed1f9d44c3bccb7934e2de1aa9fe8d8e7a7d665fd9252c43e9b257feaf", // t: 9701_w22_qp_11 PDF p3
    outline: [["M",17,6],["L",18,1],["C",16,0,14,0,13,0],["C",11,0,9,0,8,1],["C",7,2,6,3,5,4],["C",5,5,4,8,4,11],["L",4,32],["L",0,32],["L",0,37],["L",4,37],["L",4,46],["L",11,50],["L",11,37],["L",17,37],["L",17,32],["L",11,32],["L",11,11],["C",11,9,11,8,11,7],["C",11,7,11,7,12,6],["C",12,6,13,6,14,6],["C",15,6,16,6,17,6]] },
  { text: "t", key: "path:205100251d60ceb05a765a0d9315dbb4b4479cee3040a9c78ef7a9fb23355424", // t: 9701_w23_qp_11 PDF p4
    outline: [["M",21,7],["L",23,6],["C",20,2,17,0,12,0],["C",7,0,5,4,5,11],["L",5,36],["L",0,36],["C",0,37,0,37,0,37],["C",0,37,1,38,1,39],["C",4,40,6,43,10,48],["C",10,48,11,49,11,50],["C",12,50,12,50,12,49],["L",12,39],["L",21,39],["L",21,36],["L",12,36],["L",12,12],["C",12,7,13,4,16,4],["C",18,4,20,5,21,7]] },
  { text: "u", key: "path:581cba891f28e5bb094396acc44c8b052775962771bba2a180836a2ab71edb69", // u: 9701_w23_qp_11 PDF p4
    outline: [["M",51,7],["L",51,5],["C",46,3,42,2,36,0],["L",36,0],["L",36,9],["L",36,9],["C",30,2,24,0,20,0],["C",12,0,7,6,7,14],["L",7,41],["C",7,47,5,48,0,48],["L",0,50],["L",16,50],["L",16,15],["C",16,10,19,6,24,6],["C",27,6,30,7,33,10],["C",34,11,35,12,35,16],["L",35,41],["C",35,47,34,48,27,48],["L",27,50],["L",44,50],["L",44,13],["C",44,8,46,7,51,7],["L",51,7]] },
  { text: "v", key: "path:580d71d4af3b668710f76ec7110c82ff7960d82336d3e53641ef6e50d5516521", // v: 9701_s19_qp_41 PDF p11
    outline: [["M",19,0],["L",0,50],["L",9,50],["L",20,20],["C",21,17,22,13,23,10],["C",24,13,25,16,26,19],["L",37,50],["L",46,50],["L",27,0],["Z"]] },
  { text: "y", key: "path:c5cb66214df9f94413b1cd9984db677c40f4243cc44dc33cd0b5e44a1e22d868", // y: 9701_w22_qp_41 PDF p2
    outline: [["M",3,1],["L",2,6],["C",4,6,5,6,6,6],["C",7,6,8,6,9,7],["C",10,7,11,8,11,8],["C",11,9,12,11,13,13],["C",13,13,13,14,13,14],["L",0,50],["L",6,50],["L",14,29],["C",15,27,16,24,16,21],["C",17,24,18,27,19,29],["L",27,50],["L",33,50],["L",19,14],["C",18,10,16,7,16,6],["C",15,4,13,2,12,1],["C",11,0,9,0,7,0],["C",6,0,5,0,3,1]] },
  { text: "\u0394", key: "path:3a3ae535090b891236a77e8141d19d270ee38a870dda3f0073c85e52799305ed", // Δ: 9701_s19_qp_41 PDF p11
    outline: [["M",0,0],["L",43,0],["L",23,50],["Z"],["M",20,38],["L",35,3],["L",5,3],["Z"]] },
  { text: "\u0394", key: "path:eafa58713f6db8d16fe7aee97fdc6d46ed3ef6207c6e3eba4345735b3f03dda2", // Δ: 9701_s19_qp_11 PDF p7
    outline: [["M",35,3],["L",21,38],["L",5,3],["L",35,3],["Z"],["M",44,0],["L",0,0],["L",23,50],["L",44,0]] },
  { text: "\u0394", key: "path:0c6fb4b4f8b7561761ecf5cbd83ff5b5721a2a0af9d16e57a8d7072af4d89885", // Δ: 9701_w23_qp_11 PDF p4
    outline: [["M",47,0],["L",0,0],["L",22,50],["L",24,50],["Z"],["M",35,7],["L",21,39],["L",7,7],["L",35,7]] },
  { text: "\u0394", key: "path:dceedbc1771aade13fd3e739f4bbb86eff204b3830053396c7efed437482a066", // Δ: 9701_s18_qp_11 PDF p12
    outline: [["M",43,0],["L",0,0],["L",23,50],["L",43,0],["Z"],["M",34,3],["L",20,38],["L",4,3],["L",34,3]] },
  { text: "\u03c0", key: "path:c05c3e19b0a92bcd96ea8c4b4a00b894c1196c3b84044d15d65e9cc3de2f490c", // π: 9701_w23_qp_11 PDF p4
    outline: [["M",49,16],["L",51,16],["C",51,9,47,0,39,0],["C",33,0,29,7,29,14],["C",29,23,30,33,31,41],["L",21,41],["C",20,33,22,0,10,0],["C",5,0,3,3,3,7],["C",3,8,4,9,5,9],["C",10,11,14,13,16,41],["C",10,41,5,40,2,35],["L",0,35],["C",4,45,8,50,20,50],["L",51,50],["L",51,41],["L",38,41],["C",37,38,37,31,37,25],["C",37,21,37,17,37,15],["C",38,12,39,9,43,9],["C",45,9,48,10,49,16]] },
  { text: "\u03c3", key: "path:55b81d5b03b1bf3cd15d8282882240a14276e91ce537eab404e657cdd74ff66c", // σ: 9701_w23_qp_11 PDF p4
    outline: [["M",53,41],["L",34,41],["C",39,33,48,33,48,22],["C",48,11,37,0,23,0],["C",10,0,0,12,0,24],["C",0,42,11,50,23,50],["L",53,50],["L",53,41],["Z"],["M",38,20],["C",38,28,33,38,27,41],["C",20,41,10,39,10,27],["C",10,14,18,3,25,3],["C",34,3,38,12,38,20]] },
  { text: "\u29b5", key: "path:bce0e9929dda568980c2f535c1e71a3fe70e8afd7774ab1f175efee51d2571a8", // ⦵: 9701_w23_qp_11 PDF p4
    outline: [["M",58,23],["L",54,23],["C",53,10,42,0,29,0],["C",16,0,5,10,4,23],["L",0,23],["L",0,27],["L",4,27],["C",5,40,16,50,29,50],["C",42,50,53,40,54,27],["L",58,27],["L",58,23],["Z"],["M",9,27],["L",49,27],["C",48,38,40,46,29,46],["C",18,46,10,38,9,27],["Z"],["M",49,23],["L",9,23],["C",10,12,18,4,29,4],["C",40,4,48,12,49,23]] },
  { text: "r", key: "path:781a13de41f41752ba03cccba3a84dc599b65835c842ed2d2b8272043bd15c99", // r: 9701_w22_qp_11 PDF p3
    outline: [["M",0,0],["L",0,49],["L",7,49],["L",7,41],["C",9,45,11,47,13,48],["C",14,49,16,50,18,50],["C",21,50,24,49,27,47],["L",24,40],["C",22,41,20,41,18,41],["C",16,41,14,41,13,40],["C",11,39,10,37,10,35],["C",9,32,8,29,8,26],["L",8,0],["L",0,0]] },
  { text: "e", key: "path:b3da283050279c0879b4a08adb4083eafa7cc240fb1974655566354c755d28ad", // e: 9701_w22_qp_11 PDF p3
    outline: [["M",9,30],["L",36,30],["C",35,34,34,37,33,39],["C",30,42,27,43,22,43],["C",19,43,16,42,13,40],["C",11,37,9,34,9,30],["Z"],["M",35,16],["L",44,15],["C",43,11,40,7,37,4],["C",33,1,28,0,23,0],["C",16,0,10,2,6,6],["C",2,11,0,17,0,25],["C",0,33,2,39,6,43],["C",10,48,16,50,22,50],["C",29,50,34,48,38,43],["C",42,39,44,33,44,25],["C",44,25,44,24,44,23],["L",8,23],["C",9,18,10,14,13,11],["C",16,8,19,7,23,7],["C",26,7,28,7,30,9],["C",33,11,34,13,35,16]] },
  { text: "a", key: "path:4c71c6ba0c4d152e23dda5afd07f579d10592466641c63b3dcccb603ee405bdb", // a: 9701_w22_qp_11 PDF p3
    outline: [["M",33,25],["C",30,24,26,23,20,22],["C",17,22,14,21,13,20],["C",12,20,11,19,10,18],["C",9,17,9,15,9,14],["C",9,12,9,10,11,9],["C",13,7,15,6,18,6],["C",21,6,24,7,27,8],["C",29,10,31,12,32,14],["C",33,16,33,19,33,22],["L",33,25],["Z"],["M",34,7],["C",31,4,28,3,25,2],["C",23,1,20,0,16,0],["C",11,0,7,1,4,4],["C",1,6,0,10,0,14],["C",0,16,1,18,2,20],["C",3,22,4,24,6,25],["C",8,26,9,27,12,27],["C",13,28,16,28,19,29],["C",25,29,30,30,33,31],["C",33,33,33,33,33,34],["C",33,37,33,39,31,41],["C",29,42,26,43,22,43],["C",18,43,15,43,13,41],["C",12,40,10,38,9,34],["L",1,35],["C",2,39,3,41,5,43],["C",7,46,9,47,12,48],["C",15,49,19,50,23,50],["C",27,50,30,50,33,49],["C",36,48,37,46,39,45],["C",40,43,41,42,41,39],["C",41,38,42,36,42,32],["L",42,21],["C",42,14,42,9,42,7],["C",42,5,43,3,44,1],["L",36,1],["C",35,3,34,5,34,7]] },
  { text: "H", key: "path:8add6fda2ff3bb37b23a10751bb55a57f4b5144d9bf4d612eed6915b85a337c7", // H: 9701_w23_qp_11 PDF p4
    outline: [["M",59,50],["L",59,49],["C",55,48,54,48,53,43],["L",43,6],["C",43,6,43,5,43,4],["C",43,2,44,2,49,1],["L",49,0],["L",28,0],["L",28,1],["C",33,2,35,3,36,7],["L",41,25],["L",19,25],["L",14,6],["C",13,6,13,5,13,5],["C",13,2,14,2,19,1],["L",19,0],["L",0,0],["L",0,1],["C",4,2,5,3,7,8],["L",16,41],["C",16,43,17,44,17,46],["C",17,48,15,48,11,49],["L",11,50],["L",31,50],["L",31,49],["C",27,48,25,47,24,43],["L",20,28],["L",41,28],["L",45,41],["C",45,43,46,44,46,46],["C",46,47,45,48,41,49],["L",41,50],["L",59,50]] },
  { text: "n", key: "path:2de99362f65cd7c901779021b607ba312a0cf30758821b6e91f4abbe227a9972", // n: 9701_w23_qp_11 PDF p4
    outline: [["M",51,0],["L",28,0],["L",28,2],["C",34,2,35,4,35,11],["L",35,33],["C",35,41,33,44,27,44],["C",24,44,21,43,16,38],["L",16,8],["C",16,4,18,2,23,2],["L",23,0],["L",0,0],["L",0,2],["C",6,2,7,4,7,10],["L",7,37],["C",7,42,6,44,3,44],["C",2,44,1,44,0,43],["L",0,45],["C",6,47,10,48,15,50],["L",16,50],["L",16,41],["L",16,41],["C",22,48,27,50,32,50],["C",40,50,44,44,44,33],["L",44,9],["C",44,3,46,2,51,2],["L",51,0]] },
  { text: "i", key: "path:9e69e9815c24b29134e52ed3bc00133504c12c4e5ecf70e86fef4ac14c91027b", // i: 9701_w23_qp_11 PDF p6
    outline: [["M",12,46],["C",12,44,10,43,8,43],["C",6,43,5,44,5,46],["C",5,48,6,50,8,50],["C",10,50,12,48,12,46],["Z"],["M",17,0],["L",0,0],["L",0,1],["C",5,1,6,2,6,8],["L",6,24],["C",6,28,5,29,3,29],["C",3,29,2,29,0,28],["L",0,30],["L",12,34],["L",12,33],["L",12,8],["C",12,2,13,1,17,1],["L",17,0]] },
  { text: "a", key: "path:0c5be8fe927b2c69dc69ef83d043ec3e480e95736100cf863b9028a688f1d393", // a: 9701_w23_qp_11 PDF p6
    outline: [["M",43,8],["L",43,5],["C",40,1,37,0,34,0],["C",30,0,27,2,27,8],["L",27,8],["C",21,1,16,0,11,0],["C",5,0,0,4,0,11],["C",0,17,3,21,7,24],["C",11,26,15,28,27,32],["L",27,38],["C",27,44,23,47,18,47],["C",14,47,11,45,11,42],["C",11,40,11,40,11,38],["C",11,36,9,33,7,33],["C",4,33,2,35,2,38],["C",2,41,4,44,7,47],["C",10,49,15,50,20,50],["C",26,50,30,48,32,45],["C",35,42,35,40,35,33],["L",35,13],["C",35,8,37,6,39,6],["C",40,6,41,7,43,8],["Z"],["M",27,15],["L",27,30],["C",20,27,16,25,13,23],["C",10,20,9,18,9,14],["C",9,9,13,6,17,6],["C",19,6,21,7,23,8],["C",26,10,27,11,27,15]] },
  { text: "m", key: "path:268c3b7c9ac1778d0be2d1a411a44d1d1f9f3b124e21f6f976a827babc87ba3e", // m: 9701_w23_qp_11 PDF p6
    outline: [["M",83,0],["L",59,0],["L",59,2],["C",65,2,66,3,66,10],["L",66,32],["C",66,41,64,44,58,44],["C",52,44,49,42,46,38],["L",46,10],["C",46,3,48,2,54,2],["L",54,0],["L",29,0],["L",29,2],["C",36,2,37,3,37,9],["L",37,32],["C",37,40,34,44,30,44],["C",26,44,20,42,18,40],["C",17,39,17,38,17,38],["L",17,8],["C",17,3,18,2,24,2],["L",24,0],["L",0,0],["L",0,2],["C",6,2,8,3,8,10],["L",8,37],["C",8,42,7,44,4,44],["C",3,44,2,44,0,43],["L",0,45],["C",6,47,10,48,15,50],["L",16,50],["L",16,42],["L",17,42],["C",24,49,28,50,33,50],["C",39,50,43,47,45,41],["C",51,47,56,50,62,50],["C",71,50,75,43,75,30],["L",75,8],["C",75,3,76,2,80,2],["L",83,2],["L",83,0]] },
  { text: "b", key: "path:a4949d0e44f47a2e5fba658d7379c7946093202e68f54ef2546fe4f7323ad1d5", // b: 9701_w23_qp_11 PDF p6
    outline: [["M",11,50],["L",11,28],["C",12,32,16,34,21,34],["C",28,34,34,27,34,18],["C",34,7,26,0,17,0],["C",11,0,5,2,5,5],["L",5,42],["C",5,45,4,46,1,46],["C",1,46,0,46,0,46],["L",0,47],["L",2,47],["C",6,48,7,49,10,50],["Z"],["M",11,24],["L",11,6],["C",11,4,14,2,18,2],["C",21,2,23,3,25,5],["C",26,8,27,11,27,15],["C",27,19,26,23,24,26],["C",23,28,21,29,18,29],["C",14,29,11,27,11,24]] },
  // (The ring of a ⦵ drawn from its outer edge first: "ΔG⦵ = −36.2 kJ mol⁻¹", "ΔH⦵f", "S⦵". Compared by Claude on 2026-12-28; awaiting the owner's confirmation.)
  { text: "o", key: "path:ac7b63170352c0bb3f33fc158b682356699fff80409e68707e0dc2577c6345fa", // o: 9701_s25_qp_42 PDF p7; shape confirmed by the owner 2026-12-28
    outline: [["M",6,44],["C",10,48,16,50,22,50],["C",27,50,30,49,34,47],["C",38,45,40,42,42,39],["C",44,35,45,30,45,24],["C",45,17,43,11,39,6],["C",34,2,29,0,22,0],["C",17,0,12,2,7,5],["C",2,10,0,16,0,25],["C",0,33,2,39,6,44],["Z"],["M",12,11],["C",15,8,18,7,22,7],["C",26,7,30,8,32,11],["C",35,14,36,19,36,25],["C",36,31,35,36,32,39],["C",30,42,26,43,22,43],["C",18,43,15,42,12,39],["C",10,36,8,31,8,25],["C",8,19,10,14,12,11],["Z"]] },
  { text: "o", key: "path:c3e179a7d665106d309ff979bc14db7bc56819675a7cd2b6dc3f401c8ebb1726", // o: 9701_w23_qp_11 PDF p6
    outline: [["M",47,26],["C",47,11,37,0,23,0],["C",10,0,0,11,0,25],["C",0,40,10,50,24,50],["C",37,50,47,40,47,26],["Z"],["M",37,23],["C",37,30,35,37,32,42],["C",29,45,26,47,22,47],["C",15,47,10,41,10,30],["C",10,22,11,14,15,8],["C",18,5,21,3,25,3],["C",33,3,37,10,37,23]] },
  { text: "f", key: "path:f9f6fd98c628b2d97ec8e7db4c15c9a8d83dc13ed43c102a9dc309b2033f4b3a", // f: 9701_w23_qp_11 PDF p6
    outline: [["M",0,33],["L",6,33],["C",6,39,7,41,9,45],["C",11,48,14,50,19,50],["C",23,50,27,48,27,45],["C",27,44,25,42,24,42],["C",22,42,21,43,20,45],["C",19,47,18,48,16,48],["C",14,48,12,46,12,41],["L",12,33],["L",21,33],["L",21,31],["L",12,31],["L",12,8],["C",12,2,13,1,19,1],["L",19,0],["L",0,0],["L",0,1],["C",5,1,6,2,6,8],["L",6,31],["L",0,31],["L",0,33]] },
  { text: "c", key: "path:625df1440bea00b9d6dd136a8088d8331c0bf67964e52f20b3763c4551e3b596", // c: 9701_w23_qp_11 PDF p6
    outline: [["M",40,18],["L",41,17],["C",38,10,36,7,32,4],["C",29,1,25,0,20,0],["C",8,0,0,10,0,24],["C",0,32,3,40,9,45],["C",13,48,18,50,23,50],["C",32,50,40,45,40,39],["C",40,37,37,35,35,35],["C",32,35,30,36,30,39],["L",29,42],["C",28,46,26,47,23,47],["C",14,47,8,39,8,28],["C",8,16,15,8,25,8],["C",31,8,35,10,40,18]] },
  { text: "v", key: "path:2adf2bc0a8693af453a76817519eea4f40b4193e544c48df2b563eabfef804f0", // v: 9701_w23_qp_11 PDF p6
    outline: [["M",49,50],["L",49,48],["C",46,48,45,47,42,40],["L",29,5],["C",27,1,26,0,26,0],["C",25,0,24,1,24,3],["C",23,3,23,4,23,5],["L",10,36],["C",5,47,4,48,0,48],["L",0,50],["L",21,50],["L",21,48],["C",17,48,16,47,16,45],["C",16,44,16,43,17,41],["L",28,14],["L",39,42],["C",39,43,39,44,39,45],["C",39,47,38,48,34,48],["L",34,50],["L",49,50]] },
  { text: "p", key: "path:75dfb7190723c4651e040a34a3128e3d7619df32bc3625d7099c16bf8ab30aa2", // p: 9701_w23_qp_11 PDF p6
    outline: [["M",11,50],["L",11,44],["C",15,48,18,50,22,50],["C",29,50,34,43,34,34],["C",34,24,28,15,19,15],["C",16,15,14,16,11,18],["L",11,7],["C",11,2,12,1,18,1],["L",18,0],["L",0,0],["L",0,1],["C",4,2,5,3,5,6],["L",5,41],["C",5,44,5,45,2,45],["C",1,45,1,45,0,45],["L",0,46],["C",4,47,7,48,11,50],["Z"],["M",11,41],["L",11,23],["C",11,20,16,18,19,18],["C",24,18,28,23,28,31],["C",28,40,24,46,19,46],["C",16,46,11,43,11,41]] },
  { text: "s", key: "path:037035089bdda6a5b94eba75b7a4a31249cb0c2c74f5272f9b5f9dd5f18ca6a4", // s: 9701_w23_qp_11 PDF p6
    outline: [["M",11,33],["L",22,26],["C",29,22,32,19,32,13],["C",32,6,25,0,17,0],["C",14,0,11,0,9,1],["C",6,2,5,2,4,2],["C",3,2,2,2,1,1],["L",0,1],["L",0,17],["L",2,17],["C",4,7,8,2,15,2],["C",21,2,24,6,24,10],["C",24,14,22,16,19,18],["L",13,21],["C",4,26,0,31,0,37],["C",0,45,6,50,15,50],["C",17,50,20,50,22,49],["C",23,48,24,48,25,48],["C",25,48,26,48,27,49],["L",28,49],["L",28,35],["L",27,35],["C",24,44,21,48,15,48],["C",10,48,7,45,7,40],["C",7,38,8,35,11,33]] },
]);

// Ordinary letters, digits and signs read by outline only for glyphs that carry
// no text: Word embeds a second, renumbered ArialMT subset without ToUnicode for
// the labels of structural formulae, and a page may hold no mapped glyph of the
// same shape to read them by (mupdf-evidence.js, "sibling-outline"). Never
// applied to mapped glyphs: a small-caps font draws "n" with N's outline. Each
// shape is the mapped ArialMT glyph of the same outline in the same papers. IB
// Chemistry HL Paper 1 Nov 2024 Q32 (PDF p17, "OCH₃", "NH₂"), Q39 (PDF p21,
// "CH₃", "H₃C") and PDF pp8 and 19; an IB Chemistry HL Paper 1 TZ1 specimen,
// PDF pp7, 15 and 16. Rendered and compared by Claude on 2026-12-23; awaiting
// the owner's confirmation.
export const blankOutlines = Object.freeze({
  "84798e71cb90b96aa5af284b9772f58d1f87954e5f0a90a9675a420452be298f": "C",
  "a028a09144c8129595cfd90a31bdca81575159f5ff11dbe620cf7f3500fc337a": "H",
  "08b35decdda61355e143b000308c975d34136c16ab22ddba001face16214ae8c": "O",
  "22004c518aa03a2ce12bb9c7ab463c8749b3660663129dfe830ca853a0ce2ea8": "N",
  "c0f591c660e1be814734bf6b43df419f9229a727132ee62c812599ebbf8fdb8d": "S",
  "4753f5d08f8001d9f8b95ce7e7ff43744378d317b0b768251da207b50a487f36": "B",
  "3f3283ea594f42e9f044296daced846b2953bcd6823f9791fa99258a2784437a": "r",
  "af8f2ef465a59858cf0178dbe782f046a003ab5b702197a3e1ea271ad462e848": "a",
  "b4f5c55c05086910389498e7fe7a520d804c25ab54d7b55a2a4322936282b9b7": "q",
  "b2990f4521eaff6efe0ace59c89d3b8a381e711fec1b050c80a283c6e0580a35": "1",
  "a20a403e15b79f09dec25a16a1e108fe3b100486aa79227e5f41c88516af4f23": "2",
  "7811d3e316367b602e595f3b69fa42180b0251e42150e81216a23b6549761d63": "3",
  "8b891b7c81a504f987cad1aefc6767f574bc0dd391da70085316a93d39d09933": "(",
  "5dc0650ca52c04888bade826aa2ed2486e97d0d67a850d7d03480bbb94055248": ")",
  "aacd9700faad3bf5cf5311af32b80f5f02267e1820c744e6d6a5d74b55b8e039": "+",
  // Times New Roman's full stop where the subset's ToUnicode maps code 2E to
  // U+FFFD (Cambridge 0580 m23 Paper 22, every sentence end; Q12, PDF p5 and
  // Q19, PDF p8). Rendered and compared by Claude on 2026-12-23; awaiting the
  // owner's confirmation.
  "241355555058712a7315a41dd41b9ddbeca21a101f7a330e412bd8873d0a2e0a": ".",
  // The same full stop in a second merged font that carries no ToUnicode at
  // all ("AllAndNone2": Cambridge 0580 w24 Paper 23, every sentence end; Q19,
  // PDF p9 "√(x + 2)." and "y = 3."). Rendered and compared by Claude on
  // 2026-12-24; awaiting the owner's confirmation.
  "7b87e4cac61824fc5a97847590ce2ff2296fab8165633707dc59d4115668b1db": ".", // awaiting the owner's confirmation
  // The same sweep (2026-12-25): letters, digits and signs drawn without any
  // text, each the mapped glyph of the same outline or read on the rendered
  // page by Claude; every line awaits the owner's confirmation.
  "f75571535c71ca1661c04494c8038d4d088869689b45c54f97c7e0be0d948c20": "A", // A ArialMT "A": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "d8613694c58754c9b77133f2f1e9db12b715d9ca56300d550763023346150ec7": "b", // b ArialMT "b": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "bd8ec2b2e96d85c20b129f4d730a6029852f7f4a3b8c8cf951f3bf4848a4c02d": "c", // c ArialMT "c": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "10c477e6112f9befd3dc27c15865536a878bb820b9cec1a09ef0c2c95df4b356": "D", // D ArialMT "D": 9701_m19_qp_52 PDF p3; shape confirmed by the owner 2026-12-27
  "f5d464a2c8e30f761fd0084be30a352eab4602b171be22997e40dfdb3e22430f": "d", // d ArialMT "d": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "ed325a5ce19d9dd786792aa09a0dfb8b27c5676c0c39d83972887dacb369ed25": "E", // E ArialMT "E": 9701_s21_qp_32 PDF p6; shape confirmed by the owner 2026-12-27
  "a364d05bcbd3e4cfe39b9db4b21da61ff0456c21c62888b54be33282c6b4a697": "e", // e ArialMT "e": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "b9b05d733b25d9cb621511c19fb24ff1f690f4fc56fad90aa80726caa1955b68": "F", // F ArialMT "F": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "35b0d15321c77c6fa80553384e4063a0f0e1b801425257b5821805902a252bec": "f", // f ArialMT "f": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "9d6c889cd185bdc6c9ab06f328a200b01e3d836db62b4bafc13df27a7e663d7a": "G", // G ArialMT "G": 9701_w21_qp_21 PDF p4; shape confirmed by the owner 2026-12-27
  "3a58f9896a8fa848f2a25de451e36d57a44b42cb590d0c591ebeb69f24b00439": "g", // g ArialMT "g": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "295a3d990a864b2868e8e63791853ae843ff4de23c1a0e2b6cd5282d2bdbbf84": "h", // h ArialMT "h": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "e685063f31e623e8e7df0f38ab79a0ab61974111fd7240cf14736bff1f10fc01": "I", // I ArialMT "I": 9701_w21_qp_21 PDF p4; shape confirmed by the owner 2026-12-27
  "53ab9fec4ec68cca2ff21c8f85e7551c962463a0e6ac0cfb3b5e79d46a5bc942": "i", // i ArialMT "i": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "d30e6e6228adcd88893d0a73196dcddda7928689eb6ea1a7471d25d88a3cb01f": "J", // J ArialMT "J": 9701_w21_qp_21 PDF p3; shape confirmed by the owner 2026-12-27
  "ba9456d197b4d7b93da26757c9eb9bbcb16560fc033d7ba78a88c7d2728bb9c4": "K", // K ArialMT "K": 9701_w20_qp_42 PDF p3; shape confirmed by the owner 2026-12-27
  "ef699a30aaceaf7c0f006405a4d7bdc4755f0c104de2a1acb27878948678f6b7": "k", // k ArialMT "k": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "fd48ffe8de9efc9ee436b84b656c0e74c1e3ab471dfa3c7e60f6724e8db8719d": "L", // L ArialMT "L": 9701_w21_qp_42 PDF p10; shape confirmed by the owner 2026-12-27
  "c785ae4066078aaffcba9c0e7481ae48559377c4a22f3777bce3e126fbf656f9": "l", // l ArialMT "l": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "2c93df0b9b4306e5401d12456ab71294f98c5d46f8e6cf19de47edc651ea8bdb": "M", // M ArialMT "M": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "192b323fa97ac49622a2241e61f6a4918dd69fa900b6ae31a65a053e5a0861c5": "m", // m ArialMT "m": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "b10ccf894c80841ea37344eba66aac7db13e54b3fc096b6ecef7a88c54a729d1": "n", // n ArialMT "n": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "6a4b6ba420e92ac78d0e11a4450e4eb790a8a0463c7d457032bdb9887b539285": "o", // o ArialMT "o": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "9ba2965102c64e7d9dc2aa86013f5d0b97ed699e3a5a128a55d84c4cce02f6b0": "P", // P ArialMT "P": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "8e9f84fea9d3d49e6886f2e632182d84f58a8cd85cb904d9fd731dd3f6545486": "p", // p ArialMT "p": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "19c1b67a8f04464e1fd31b4a3cbc0e6e90331019570fdc6094dde07fb95a4910": "R", // R ArialMT "R": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "74b00e82e0aabaa50851985246658c8863d8a131cbc3837a0648defaff21a095": "s", // s ArialMT "s": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "212b6251a2a51d6f492faf21e60cf28653e259bdc43911dab33b11b92141a662": "T", // T ArialMT "T": 9701_s21_qp_32 PDF p4; shape confirmed by the owner 2026-12-27
  "573580dc95e7314dc7ab016bcc3addf6292af3036ee106924108945279f9a2bf": "t", // t ArialMT "t": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "440a5c966f745ac883591886dad210b4e4bd06fe603ad7cd8e4f120f2a1fecd5": "U", // U ArialMT "U": 9701_w21_qp_31 PDF p6; shape confirmed by the owner 2026-12-27
  "9ceb9ac62d3e4625239383a477966e5ab8e68b29c239276d0f8f3437ad85dd23": "u", // u ArialMT "u": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "bbc440cace100790c18f4d286c3f36ad2fe7f304dba214a31ffc32e761419b39": "V", // V ArialMT "V": 9701_w21_qp_41 PDF p18; shape confirmed by the owner 2026-12-27
  "d89bf9d0afa5ec98705340533ae360ebbb3d7dd4ad06f6358786e13d00a6e322": "v", // v ArialMT "v": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "55bb757c08eb4f9d15152c9f3abc6a6d5028b66928eeb7457fac7f9b588372b6": "W", // W ArialMT "W": 9701_s21_qp_32 PDF p4; shape confirmed by the owner 2026-12-27
  "a0c9e952c69ba765d28e3dafc75265668ab909039531e978ccc8277312677800": "w", // w ArialMT "w": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "37844d6982f828fe326f8815c24174c63c5c691e6f87bf79edd9e67450c9d2cb": "X", // X ArialMT "X": 9701_w20_qp_52 PDF p4; shape confirmed by the owner 2026-12-27
  "f458c58bba816b1b7ba77c7228419718e62e8cf83596cf7d25be18680f8a98ce": "x", // x ArialMT "x": 9701_s21_qp_32 PDF p4; shape confirmed by the owner 2026-12-27
  "a420018c4d005e23b44688e1fdf3d05cd07d03736064f86ee54162974e588cef": "Y", // Y ArialMT "Y": 9701_s21_qp_32 PDF p4; shape confirmed by the owner 2026-12-27
  "db74f009e62f26f6c170650e3ec3dd133f3a8957700884262bc7c54776560760": "y", // y ArialMT "y": 9701_m23_qp_42 PDF p27; shape confirmed by the owner 2026-12-27
  "fbf3a61589b18211da471aa7804af93758399818fb56fec138cfb87f01af7df3": "Z", // Z ArialMT "Z": 9701_s21_qp_31 PDF p6; shape confirmed by the owner 2026-12-27
  "8c4582c7e05fecfd6ec8b2ec735d7df09a7af0c52de58ff54fddbc875088085e": "z", // z ArialMT "z": 9701_w21_qp_31 PDF p6; shape confirmed by the owner 2026-12-27
  "2179b9f2d2977f14be3aac430fcf1d14bec250b418a065d777dc38e054e6860b": "0", // 0 ArialMT "0": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "f726ca65f22ce8b95403061d8b42d77d2f88e272eff1656d49c15db904618b5b": "0", // 0 CambriaMath "0": 0625_w24_ms_43 PDF p17; shape confirmed by the owner 2026-12-27
  "feaf4faec4fec3aa14b4dd49a5684806760a7d97a0c5b365ce5b09f5e30661b1": "3", // 3 CambriaMath "3": 0625_w24_ms_43 PDF p17; shape confirmed by the owner 2026-12-27
  "5a9f9ebd93d3d4920b79b328cf6d12b1018e9d7ffdc2a8e3360550da0c36a821": "4", // 4 ArialMT "4": 9701_s21_qp_32 PDF p4; shape confirmed by the owner 2026-12-27
  "34008667c9dbe60f8f34509c19e98114d005bf6c6dfdcc2bf7d792587fd39a23": "5", // 5 ArialMT "5": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "9123a31d512c947743dde2582447f2c88ec158dc5ee49e411678164a0f3cb1e3": "6", // 6 ArialMT "6": 9701_w21_qp_31 PDF p2; shape confirmed by the owner 2026-12-27
  "6914cbb040bcfd49eb49b25410e23b5f21478373855aa756de31e40485715678": "7", // 7 ArialMT "7": 9701_w19_qp_34 PDF p6; shape confirmed by the owner 2026-12-27
  "95351f1ee0561369bc6f650b964ec954611d7ff659ac44ffce6507fc7537492d": "8", // 8 ArialMT "8": 9701_w19_qp_34 PDF p6; shape confirmed by the owner 2026-12-27
  "5603bfb65606240ad43cde1d77fb832d6c6bd833f8a6b4b91bc59dc21a1623f4": "(", // ( CambriaMath "(": 9709_s25_ms_12 PDF p14; shape confirmed by the owner 2026-12-27
  "544b6bcf8eca2e7e1d2d838051e4b72a1853213548d81a667141ccd5d441fd03": ")", // ) CambriaMath ")": 9701_w25_ms_44 PDF p8; shape confirmed by the owner 2026-12-27
  "4bb428912686d4eb86042ffc6d5ebc5e032fcdf8bd41227104bafafffefbe439": "+", // + CambriaMath "+": 0625_w24_ms_43 PDF p17; shape confirmed by the owner 2026-12-27
  "0b81ac86b0e7a119d254bb13fee263c875c442d7fceeaf5eb47b9fb02b323156": ",", // , ArialMT ",": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "2491551baeafe512f7ed45065972f7ecaa1551f461821be5b41b3c838d4e79f3": "-", // - ArialMT "-": 9701_s21_qp_32 PDF p7; shape confirmed by the owner 2026-12-27
  "99bf600056639428de8b943e823e6fa427a3ef5089327f3eb3c385bc0a62bb3e": ".", // . ArialMT ".": 9701_s21_qp_32 PDF p2; shape confirmed by the owner 2026-12-27
  "c4fe245ed49cf1db66b54286cee51257a65d5192fa3a013245c0a80a29376090": ".", // . MMTimesRoman ".": 0580_s21_qp_43 PDF p12; shape confirmed by the owner 2026-12-27
  "38eed83d43bcdacbbcff65e019b8a79e5ac0bd5478fef9c222f6c9258b20ac5b": ":", // : ArialMT ":": 9701_s21_qp_32 PDF p7; shape confirmed by the owner 2026-12-27
  "d578bbbdec7633f8c29b039f53935aad8a464015b0f2f5aea6ea7916cc22e5e0": "=", // = ArialMT "=": 9701_w21_qp_31 PDF p5; shape confirmed by the owner 2026-12-27
  "0ab5d9dfef9e728740af0d7ff6c6b451d004219acadc428ee49e3a4a6bf78e6e": "=", // = CambriaMath "=": 0606_w25_ms_23 PDF p10; shape confirmed by the owner 2026-12-27
  "1245b7fbd8ef26e2d4447efa75d9f34867e4c9bf6431a3012bbadddf0f152855": ">", // > CambriaMath ">": 0606_w23_ms_22 PDF p6; shape confirmed by the owner 2026-12-27
  "5b4d0ad34cac49836777192408bc66e4dbf2a8bdb83b888d191b42c5eb7e3c3a": "?", // ? ArialMT "?": 9701_s21_qp_53 PDF p3; shape confirmed by the owner 2026-12-27
  "db93717b5406082ed6224528dcef612f296d7b265019412d745756064a3328f6": "\u00f7", // ÷ CambriaMath "÷": 9701_w25_ms_44 PDF p8; shape confirmed by the owner 2026-12-27
  "49859a2a404cd860cdbdec7816fd52096d218555d4ffd29c6fb4e13e7160790e": "\u2013", // – ArialMT U+2013: 9701_w21_qp_31 PDF p2; shape confirmed by the owner 2026-12-27
  "8bf4ebe608a350aa06b599ca444e74828ab118dc6155e703482c5b4848cd7430": "\u2022", // • Wingdings-Regular U+F09F: 9701_m24_ms_42 PDF p5; shape confirmed by the owner 2026-12-27
  "87fabce5f2ccbb77bc71079fc7ea54c99bf649614d7e66246295cce38de8f9e8": "\u2212", // − CambriaMath U+2212: 0580_s25_ms_31 PDF p9; shape confirmed by the owner 2026-12-27
  "c845aac58609a631fec7c515bbf7e7227006f7b7b51bd54fb4114ee15d1cb8bf": "\u2713", // ✓ Wingdings2 U+F050: 9701_s24_ms_53 PDF p5; shape confirmed by the owner 2026-12-27
  "390822595ef59a3449eae7638bb4e9b118daa92b59dcedaf64a1681b6982f088": "\u2a7d", // ⩽ EuclidMathTwo U+F084: 9231_s23_ms_43 PDF p6; shape confirmed by the owner 2026-12-27
  "c1a16d6ca8d75e9f8c4394a6e291ca1ef3d5c380dcd5364d05fb2694a40740b7": ".", // . AllAndNone2 no text: 0625_w24_qp_43 PDF p2; shape confirmed by the owner 2026-12-27
  "5a74f999ab7aa2712bb44c28a05d8b36184d873464202b23a90ef9ce27e453a0": "/", // / ArialMT "/": 9701_m19_qp_52 PDF p6; shape confirmed by the owner 2026-12-27
  "56a7eb93eb3a9a158ab111d90e663e4953e2956f739231ac0a0ac74c79517076": "9", // 9 ArialMT "9": 9701_s21_qp_32 PDF p4; shape confirmed by the owner 2026-12-27
  "839f6b7a2ef3a4209a1d8fc95d29cf827364a3926dc6dd580c322fc54aea138c": ".", // . AllAndNone2 no text: 0580_w25_qp_31 PDF p16; shape confirmed by the owner 2026-12-27
  "4fb4fcf3da131e317c946e17a3cfc7000600592b0614dd8ba02530466dee9958": "n", // n Arial-BoldMT "n": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "6cbad12815204608b82dc78603cba46a05d2f49acebbca655a661901889830bc": "\u00a9", // © Arial no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "21b9cc1e9620b473c388c153668e050e3d75c6205e0b4691858a4a332f2d4857": "e", // e Arial-BoldMT "e": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "d3c05cdd89c83df8fba8c073cae6d110aa9e1682134ad2b8e0017ce2b6757d14": "r", // r Arial-BoldMT "r": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "d49189db3894827675104f8331202b62370eb9b4de1a0f4bcf27c76afd864b89": "_", // _ Arial no text: 9701_w23_qp_11 PDF p1; awaiting the owner's confirmation
  "7310cceb83363277c66279507603ac0bc0efa4dc9114ea3188da9fad7f611ed6": "o", // o Arial-BoldMT "o": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "d153e7edf2d0c5d998e47f80bab508e90ed0337ebbf1fd6a4a636bde3d7c8bd9": "t", // t Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "711a7d6c357f7a7d2e31d50bfa29259ce70f280e6b77c385f1ca2d6e351f4a57": "2", // 2 CambriaMath "2": 0625_w24_ms_43 PDF p17; shape confirmed by the owner 2026-12-27
  "b3d1cd8823136c78ed4c4e0e3b9fda2dde27d9b1b29ee8c581c4b8f4ea2eb0da": "a", // a Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "5698379c7bf6f0deedd23a097167e6a8a14bc7c3696d376f59b53e8a72acfff8": "\ud835\udc65", // 𝑥 CambriaMath U+1D465: 0606_w25_ms_23 PDF p10; shape confirmed by the owner 2026-12-27
  "509faa4a3d560c60d258d352507e8b1013bcd648bff36ba108fb9a6ad440e902": "T", // T Arial,Bold no text: 9701_s23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "05d6650bafa4ef36622aa30748dea7db456161a52b68ad8a2c7e6cb7d0dc177c": "u", // u Arial-BoldMT "u": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "da180bdc97a06455cafd53b2c2a53a7d6718b880a580465b0069b6215ce8c81c": "I", // I Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "c7c56f2ccd41bd915c4069806ec25a8f361e0cefd659c22bf45b61430931c1ee": "1", // 1 Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "0a8b527b45580becdb293b4994279806c6338f111f2e0ab3d4e89f289f535097": "s", // s Arial-BoldMT "s": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "30233cb3a24de45fe9e9649e975b871f29da0e1eca70ea059595ed5d89cfa0d3": "v", // v Arial,Bold no text: 9701_s23_qp_12 PDF p15; shape confirmed by the owner 2026-12-27
  "b6d04af75638c68c1e83a64efd8b4a66b8505b6345da7efbdb07fad7eb2778ac": "l", // l Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "69559982e05ed025f739fbf53088a15fb2ef662c3bcc28f510dd2385c7561ae6": "C", // C Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "c75cbe5809788c412129c9b4fe62b9bd75a594edf78979e44320ad2148da30d2": "A", // A Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "c14c0c0e92b28887540bf9bcf058f663d6a36479241d7e6aa2f8afce2cc9520a": "1", // 1 CambriaMath "1": 0625_w24_ms_43 PDF p17; shape confirmed by the owner 2026-12-27
  "a5d2892ca4a7f92a30c383f37a6a4702e877d736212f19d43f141f7f48fbabac": "N", // N Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "993bd5ed00959780f29c5abd9abaa0981b3c540fe142c338bda251f544f3aec5": "S", // S Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "cd3c1c19c85e4a7513cf5af6a32e2960be8b9a57f394880499553497ce73ff4e": "i", // i Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "d4d97014a02a97dcdae7d0799a2ecd8affea7ed5c340fe09daa5bff9d611cf53": "d", // d Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "1413cb675f3511dff2c0080a536cc391efc0558b51ea8bbbde494219039bd859": "O", // O Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "45ee9415dd8f76927582ac371cda0b805afce90e24528ad97e625d8949dec411": "2", // 2 Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "bfedd2d2e703e0d5e80ae7eb424fd54d3d992258a1eaf1f49e4c7c8a80d6aa2d": "[", // [ Arial,Bold no text: 9701_s23_qp_11 PDF p1; awaiting the owner's confirmation
  "73270f3ea4a884cb8f4523775bed3e99b5eaccc5b4c497c05f8005572bd84491": "m", // m Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "f87a6a259e73fdc4dd2a04947a8bf4a063fb0aadc9e7cf6ec225e2df0ad7c0e7": "R", // R Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "14886784ae2b72e13671eb50193dbfe42be3d6e8ee00e8d98d421944cc86a8a9": "0", // 0 Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "8a1a2324bb563a86e31bf98df66717d6d55f71d21ebc57e544175ebfe6d9e99d": "M", // M Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "cbb1b4febb4ed55fb8124c203a3903e6ce06397a955213202dfe0bd0f7f1f68f": "/", // / Arial,Bold no text: 9701_w23_qp_11 PDF p1; awaiting the owner's confirmation
  "503d2acbbd4a342f8d4a76934360d7482d8abdbde3995c0c1821ea2145c5b010": "3", // 3 Ari "3": 9701_s23_qp_13 PDF p13; shape confirmed by the owner 2026-12-27
  "d1a3ac6195e69d35549b3a9d55b3a00910adff5df8c7092ad66539d1a7cb4b6a": "d", // d CambriaMath no text: 9709_m19_ms_52 PDF p10; shape confirmed by the owner 2026-12-27
  "4c69a1ee1e1f307749c0426c6976abc304758989405b86e2ff3aee78e034281c": "y", // y Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "8cbb3a735aef687a210e3236d4abc877fe8f2c291b9db872fc3a1ad421718b47": "b", // b Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "30f549fa913a58ba86f71e88f445f16ae93ef023542a385f3d56b60acbbe36f5": "c", // c Arial-BoldMT "c": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "626a32c9f2af142106d7ea000f021ec7eb2494af0fa0913fd7d6fc4bd0505fca": "B", // B Ari "B": 9701_s23_qp_13 PDF p13; shape confirmed by the owner 2026-12-27
  "fc2adba0a3e20bf10bc67eedf0beb0c013956ef80045924b01431d671b79e321": "D", // D Ari "D": 9701_s23_qp_13 PDF p13; shape confirmed by the owner 2026-12-27
  "54fc0df54a39640cd99a645c76611256d25ae2cf58a00531163c467c4e54a62d": "\ud835\udc5f", // 𝑟 CambriaMath no text: 0606_w20_ms_22 PDF p6; shape confirmed by the owner 2026-12-27
  "32e066c2cc86c34add11e77bf51c4a617276994f7d697b125b05e74627317738": "9", // 9 Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "6c792c09e215910d1b16d466180c5ae195541cec97367f6494c2673727f31ab5": "7", // 7 Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "24a81e392b09a4e012dafac4a770393799f804bb2e9811b733db3a27eb981fec": "h", // h Arial-BoldMT "h": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "b94592c4fe438639ab9312724e51753c5d4609d3d30d61b0ea1e841b9bf35403": "f", // f Arial-BoldMT "f": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "9afe83ab133b64e44c3f129c09bf3fc5b479c920b4145486ed4b50bfda90d004": "\ud835\udc4e", // 𝑎 CambriaMath U+1D44E: 0606_w25_ms_23 PDF p10; shape confirmed by the owner 2026-12-27
  "a6c079fe0038300792c449433f3883aaf6993b98d87ee03df7c4614af31c43fd": "|", // | CambriaMath no text: 9231_w21_ms_13 PDF p14; shape confirmed by the owner 2026-12-27
  "ab1da9df514aae08e509659ccccbbcc1535f2dc41714908a3ac05e7ca116e453": "\u2212", // − CambriaMath no text: 0580_w20_ms_41 PDF p7; shape confirmed by the owner 2026-12-27
  "db5c7cccfe6c50cff6422e9b85d7897fcc675e6f771f63ecdb4f5e3eb15a5efc": "g", // g Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "8222744b0b0e2bebcdf6ac87149f8a476173ac86985f8b097ac935b2091b4440": "&", // & Arial,Bold no text: 9701_w23_qp_11 PDF p1; awaiting the owner's confirmation
  "22a5c05e5c8cd316d1f8abcaae40c6f3db8de652db63efc701fd1af209410bfe": "L", // L Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "6f173163f34688bb935acb759a4944142659b59595fbd6d26d623f61275ed366": "H", // H Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "825e399a33b303e4aa10a0600080cff6c69481c214137034d97bb1a0565d7a66": "E", // E Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "50367c8120035e4a2a0bdd67ce1dad4bc7d3efe2f005770a8e20997f50b3949a": "Y", // Y Arial,Bold no text: 9701_w23_qp_11 PDF p1; shape confirmed by the owner 2026-12-27
  "8c8f7a63af7252f761a22c53c3e360cfa0f74360fa640837bf3242915616b269": "5", // 5 Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "d465803c4fa81e9de68bcba40f0cd89a80b5ff39a4e00704193cf8a8e616d970": "U", // U Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "6bbe95d192a3583be039761298b7a3e4459118b5b1c2cbfe9e7727815d69322c": "F", // F Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "e2f09270934615f4c830b0557657ea43997d86a6fbe626a60ac9f753bc45e16d": "p", // p Arial-BoldMT "p": 9701_s22_qp_34 PDF p2; shape confirmed by the owner 2026-12-27
  "3bd47c45ddbe29e008fe00207c76d4ef88be3e9431a0c4af43401db20fabf85f": "4", // 4 CambriaMath "4": 0625_w24_ms_43 PDF p17; shape confirmed by the owner 2026-12-27
  "6a1cbe8f458ffaa3267e6f5819085a274e97563b9579a2194089a212b3857e6c": "8", // 8 CambriaMath no text: 0606_w20_ms_22 PDF p6; shape confirmed by the owner 2026-12-27
  "65d0d7e8171c28eb43db73dc763032255b50fe88c951e783e9767f953c2ca9e9": "6", // 6 CambriaMath "6": 9709_w23_ms_43 PDF p7; shape confirmed by the owner 2026-12-27
  "ee944e173bd42abedce92e5772e4ab19452be215c38689007d4ea4f5d97e9c61": "J", // J Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "6f47c7875db4c25a153e48871df056d7600333391f0a7370712b6a1b41c37059": ",", // , Arial,Bold no text: 9701_s23_qp_12 PDF p15; shape confirmed by the owner 2026-12-27
  "27be2eb135aa58fd124c97552a1f4041990e6ec44ef542784c6cb86386b5e6ea": "\ud835\udc63", // 𝑣 CambriaMath no text: 9709_m19_ms_52 PDF p10; shape confirmed by the owner 2026-12-27
  "fe64d1c62d680c06727d81bf4a35dac30dd353e44ea63a85d2f7e6110de0c2e5": "\ud835\udc61", // 𝑡 CambriaMath no text: 9709_m19_ms_52 PDF p10; shape confirmed by the owner 2026-12-27
  "6b506c5536809597c2a334e7fc31a541590a38352807c8124fda4c94592276f2": "\ud835\udc5f", // 𝑟 CambriaMath no text: 0580_w20_ms_41 PDF p7; shape confirmed by the owner 2026-12-27
  "779d62c44868438610b7397a143cec201ad249fcbe96bdc4d3f5ec5b7e356853": "6", // 6 Arial,Bold no text: 9701_s23_qp_12 PDF p1; shape confirmed by the owner 2026-12-27
  "b485c7a2e0fcd80ad26f8426961ccfa6c0e23f760d4a87833b997112fc048523": "|", // | CambriaMath no text: 9231_w21_ms_12 PDF p14; shape confirmed by the owner 2026-12-27
  "92eb10ee1c3495c281fcd04918163973718a1897fb1c4bab160a3e9630f7f4a9": "\ud835\udc4f", // 𝑏 CambriaMath U+1D44F: 0606_w25_ms_23 PDF p10; shape confirmed by the owner 2026-12-27
  "95886d31ace1b8262e3e491724afeedb498804ce163b3164f06eb9fe5d9d8669": "\u2460", // ① Wingdings no text: 9701_m19_ms_22 PDF p5; shape confirmed by the owner 2026-12-27
  "e036e9f444f77069739f740808ed5e71f64b451eca332bb89bdf34e669167b7c": "\u2461", // ② Wingdings no text: 9701_m19_ms_22 PDF p5; shape confirmed by the owner 2026-12-27
  "8e20eba15fe5b6e5024ebcb093c46c93bfbe5ceedaedc755874ae98a37899a7b": "\u2462", // ③ Wingdings no text: 9701_m19_ms_22 PDF p5; shape confirmed by the owner 2026-12-27
  "c5800867d233e8514fac1bd2040e94f7aca436fd82da66c6ce66d0951b0d844a": "\ud835\udc46", // 𝑆 CambriaMath no text: 0606_w20_ms_22 PDF p6; shape confirmed by the owner 2026-12-27
  "333ddaa2b8821f34d657d9b75a4856764059ff061a108090d27aa53a5216caf7": "+", // + CambriaMath no text: 0580_w20_ms_41 PDF p7; shape confirmed by the owner 2026-12-27
  "96f6ff07f810577d6a9308c685758e8aaaf24162850b8786bcafd60997792ac9": "9", // 9 CambriaMath no text: 0580_m21_ms_12 PDF p5; shape confirmed by the owner 2026-12-27
  "356384cfaabfe30b3775eb96fe0b187212dbb5c7a227abfcea8a17627f5bbb6c": "\ud835\udc67", // 𝑧 CambriaMath no text: 9709_w19_ms_62 PDF p10; shape confirmed by the owner 2026-12-27
  "0966936c02b093b66c6d6a64841ca46590ef1dcd64c8105da06b903fba98dc46": "\ud835\udc93", // 𝒓 CambriaMath no text: 0606_w19_ms_22 PDF p8; shape confirmed by the owner 2026-12-27
  "68398459bb9169ad4eb87d2834ca1cc4cece9c0d29ef64f32c31e58b55458441": "\ud835\udc50", // 𝑐 CambriaMath U+1D450: 0606_w25_ms_23 PDF p10; shape confirmed by the owner 2026-12-27
  "454d583ee484f4c09c395f786a951a153652068e5cd4c66eff14b1eab1e98995": "\ud835\udc58", // 𝑘 CambriaMath U+1D458: 9709_s25_ms_12 PDF p14; shape confirmed by the owner 2026-12-27
  "d815cee1f5c8edf95331111a11f90c1462cefd2b4ea4f0a4696f46e568de108c": "\ud835\udc5d", // 𝑝 CambriaMath no text: 0580_w20_ms_41 PDF p7; shape confirmed by the owner 2026-12-27
  "29d97bc83ec412bf1851efe5ed3d8965c669e655d302c26d81516213d277bad3": "\ud835\udc5e", // 𝑞 CambriaMath no text: 0580_w20_ms_41 PDF p7; shape confirmed by the owner 2026-12-27
  "9a8ac7033c244d00eee827e4d117706a95ed4b220221f0bb9f38780adad88c55": "\ud835\udc60", // 𝑠 CambriaMath U+1D460: 9709_w23_ms_43 PDF p6; shape confirmed by the owner 2026-12-27
  "fa3666fdda46108668802a2061ed6dc29f38d29a35d9e62a37114ff1dc3bbf05": "\ud835\udc62", // 𝑢 CambriaMath U+1D462: 9709_w23_ms_43 PDF p6; shape confirmed by the owner 2026-12-27
  "4aa799c346526a4daa0d22ad850ecce50ffb890cb25b95183d7fb57348852cc0": "\ud835\udc65", // 𝑥 CambriaMath U+1D465: 9231_w23_ms_42 PDF p13; shape confirmed by the owner 2026-12-27
  "de8c1320a49a6359bdcbcf8b63a491f01b567fa8d9be46e4baaa18da61543614": "\ud835\udc66", // 𝑦 CambriaMath U+1D466: 0606_w25_ms_23 PDF p10; shape confirmed by the owner 2026-12-27
  "79ee186e33dd2835cc28fb4e74ec0034eb0b669710ec89f806ecdf8375a0e285": "\ud835\udc66", // 𝑦 CambriaMath U+1D466: 9231_w23_ms_42 PDF p13; shape confirmed by the owner 2026-12-27
  "ee58d40333def6c61ef0b0b9190f3038ec2b024984e35ab6b16e1d8903eeb4aa": "\ud835\udefc", // 𝛼 CambriaMath U+1D6FC: 0625_w24_ms_43 PDF p17; shape confirmed by the owner 2026-12-27
  "c75de38b9aa149e8bec2906876283749a3a2cf3bb40062a58d628a1f5983460e": "\ud835\udf03", // 𝜃 CambriaMath U+1D703: 0625_w25_ms_41 PDF p13; shape confirmed by the owner 2026-12-27
  "80410225960467ae4047f4d3a2af179a98dbd1913af2f835c8634526c9ff2cb5": "\ud835\udf07", // 𝜇 CambriaMath U+1D707: 9231_w23_ms_42 PDF p13; shape confirmed by the owner 2026-12-27
  "cd629a4fd77c8a0cb7ece61f5a138415764dbf252f57d272153c2ae1da6f0109": "\ud835\udf0e", // 𝜎 CambriaMath U+1D70E: 9701_s24_ms_23 PDF p6; shape confirmed by the owner 2026-12-27
  "4042fe398ca0eb6a08bae15dfe48f2ee60b01446843c253d00809849f2fa571a": "\u2022", // • Symbol U+2022: 0625_s25_ms_31 PDF p2; awaiting the owner's confirmation
  "c3e493c8f60108a08d54c32a2ab838ecbf7da343a68ab6458a88098a9e7403c5": "\u00d7", // × SymbolMT "×": 9709_s19_ms_73 PDF p9; shape confirmed by the owner 2026-12-27
  "5e7efd9e3052386d531e842fcf9813c6d3f910546f7510e2c0061108fe9e57ef": "\u00b0", // ° Symbol U+F0B0: 9709_w22_ms_33 PDF p11; shape confirmed by the owner 2026-12-27
  "3d1e2d608cc92e35f13cfb687bfd9474be1b9eda1af3c7b07ff0f01b48acfa3d": "\u2261", // ≡ ArialMT without codes: 9701_w23_qp_11 PDF p4 "N≡N" (its twin 9701_w23_qp_13 has the code); awaiting the owner's confirmation
});
