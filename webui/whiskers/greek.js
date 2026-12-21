// Greek letters in notation. In maths a printed Greek letter is its LaTeX
// command (π → \pi); in prose it stays the printed character, which this module
// never sees. Inside mhchem \ce text the particle symbols α, β, γ are bare
// commands (\ce{^{4}_{2}\alpha}), which mhchem typesets itself; \pu units and
// \text keep their characters (the micro sign and Ω are upright units).
const COMMANDS = {
  α: "alpha", β: "beta", γ: "gamma", δ: "delta", ε: "varepsilon", ϵ: "epsilon", ζ: "zeta", η: "eta",
  θ: "theta", ϑ: "vartheta", ι: "iota", κ: "kappa", λ: "lambda", μ: "mu", ν: "nu", ξ: "xi", π: "pi",
  ρ: "rho", σ: "sigma", ς: "varsigma", τ: "tau", υ: "upsilon", φ: "varphi", ϕ: "phi", χ: "chi",
  ψ: "psi", ω: "omega", Γ: "Gamma", Δ: "Delta", Θ: "Theta", Λ: "Lambda", Ξ: "Xi", Π: "Pi",
  Σ: "Sigma", Υ: "Upsilon", Φ: "Phi", Ψ: "Psi", Ω: "Omega",
};
const PARTICLES = new Set(["α", "β", "γ"]);
// A command is closed by a space before a following letter (\pi r, not \pir).
const command = (char, next) => "\\" + COMMANDS[char] + (/[A-Za-z]/.test(next ?? "") ? " " : "");

// The particle symbols of mhchem text as bare commands.
export const ceParticles = (text) =>
  Array.from(text).map((char, index, chars) => (PARTICLES.has(char) ? command(char, chars[index + 1]) : char)).join("");

// Greek letters of a LaTeX string as commands where it is maths: outside
// \text and \pu, and inside \ce only within $…$ (particles excepted).
export function greekLatex(latex) {
  if (!/[\u0370-\u03ff]/u.test(latex)) return latex;
  const chars = Array.from(latex), stack = [];
  let mode = "math", out = "";
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (char === "\\") {
      const name = /^\\([A-Za-z]+)\s*\{/.exec(chars.slice(i, i + 16).join(""));
      if (name && /^(?:text\w*|pu|ce|operatorname)$/.test(name[1])) {
        out += name[0];
        i += name[0].length - 1;
        stack.push(mode);
        mode = name[1] === "ce" ? "ce" : "raw";
        continue;
      }
      // Any other command or escaped character is copied whole.
      const word = /^\\(?:[A-Za-z]+|.)/u.exec(chars.slice(i, i + 32).join(""))[0];
      out += word;
      i += Array.from(word).length - 1;
    } else if (char === "{") {
      stack.push(mode);
      out += char;
    } else if (char === "}") {
      mode = stack.pop() ?? "math";
      out += char;
    } else if (char === "$" && (mode === "ce" || mode === "cemath")) {
      mode = mode === "ce" ? "cemath" : "ce";
      out += char;
    } else if (COMMANDS[char] && (mode === "math" || mode === "cemath" || (mode === "ce" && PARTICLES.has(char)))) {
      out += command(char, chars[i + 1]);
    } else out += char;
  }
  return out;
}
