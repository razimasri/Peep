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
  "726ac6b02e13dad58ce5ceb14a9adc30c5e33e70016945e45ce199f62968968b": "\u221a", // √ NewMathExtn no text: 9709_s22_qp_13 PDF p7; awaiting the owner's confirmation
  "595a681efec13e07887e5e3c2b6802194f561c243f3c53f8d203f95c902e042d": "\u221a", // √ NewMathExtn no text: 9709_w22_qp_21 PDF p6; awaiting the owner's confirmation
  "48a9ebb4dac050106fb48af2d43e034c3035266476361010f0b1e964bf7f48c8": "\u2130", // ℰ MathematicalPi-Two no text: 0580_s24_qp_23 PDF p5; awaiting the owner's confirmation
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
  // Operators of Word equations drawn as filled outlines (IB Chemistry
  // 2024-2025): "×" in "% atom economy = … × 100" and in worked values
  // ("8.31 × 298"), "−" in "−Ea/RT" and in exponents ("10⁻³"). IB Chemistry
  // HL Paper 1A TZ1 May 2025 Q26 (PDF p14) and Q31 (PDF p17); HL Paper 1
  // Nov 2024, PDF pp4 and 10. Rendered and compared by Claude on 2026-12-23;
  // awaiting the owner's confirmation. The drawn "=" and "+" of the same
  // equations are identified but not shipped: read into "ln k = … + ln A"
  // rows they cost the MCQ reader the fraction (Nov 2024 Q20).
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
});
