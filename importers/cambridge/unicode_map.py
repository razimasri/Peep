# Wingdings uses both legacy byte codes and private-use code points.
WINGDINGS_MARKS = {"\uf0fc": "✓", "\xfc": "✓", "\uf0fb": "✗", "\xfb": "✗"}

UNICODE_REPLACEMENTS = {
    "Wingdings": WINGDINGS_MARKS,
    "Wingdings-Regular": WINGDINGS_MARKS,
    "Wingdings2": {"\uf050": "✓", "\uf04f": "✗"},

    "Symbol": {

        # Basic mathematical punctuation
        "\uf025": "%",
        "\uf028": "(",
        "\uf029": ")",
        "\uf02b": "+",
        "\uf02c": ",",
        "\uf02d": "−",

        # Digits encoded through Symbol
        "\uf030": "0",
        "\uf031": "1",
        "\uf032": "2",
        "\uf033": "3",
        "\uf035": "5",
        "\uf036": "6",
        "\uf037": "7",

        # Comparisons / punctuation
        "\uf03b": ";",
        "\uf03c": "<",
        "\uf03d": "=",
        "\uf03e": ">",

        # Greek capitals
        "\uf044": "Δ",
        "\uf047": "Γ",
        "\uf051": "Θ",
        "\uf053": "Σ",
        "\uf057": "Ω",

        # Brackets / logic
        "\uf05b": "[",
        "\uf05c": "∴",
        "\uf05d": "]",

        # Greek lowercase / science
        "\uf061": "α",
        "\uf062": "β",
        "\uf067": "γ",
        "\uf06c": "λ",

        # Important:
        # U+00B5 MICRO SIGN, not Greek μ.
        # The catalogue shows this in µm.
        "\uf06d": "µ",

        "\uf070": "π",
        "\uf071": "θ",
        "\uf074": "τ",

        # Braces / separator
        "\uf07b": "{",
        "\uf07c": "|",
        "\uf07d": "}",

        # Mathematical symbols
        "\uf0a2": "′",
        "\uf0a3": "≤",

        # Arrows
        "\uf0ac": "←",
        "\uf0ad": "↑",
        "\uf0ae": "→",
        "\uf0af": "↓",

        "\uf0b0": "°",
        "\uf0b1": "±",
        "\uf0b3": "≥",
        "\uf0b4": "×",
        "\uf0b5": "∝",
        "\uf0b7": "•",
        "\uf0b8": "÷",
        "\uf0b9": "≠",
        "\uf0ba": "≡",
        "\uf0bc": "…",

        # Sets
        "\uf0c6": "∅",
        "\uf0c7": "∩",
        "\uf0c8": "∪",
        "\uf0cc": "⊂",
        "\uf0cf": "∉",

        # Geometry / algebra
        "\uf0d0": "∠",
        "\uf0d6": "√",

        # Large operator
        "\uf0e5": "∑",
    },

    # SymbolMT appears to follow the same mapping for the
    # entries we've inspected, so we can initially alias it.
}

IGNORED_PUA_FONTS = {
    "BC39ShortHR",
}

# Font-agnostic: \uf0fb/\uf0fc collide with Wingdings cross/tick. Never filter on this set without checking the source font.
CONSTRUCTION_GLYPHS = {
    # Left parenthesis pieces
    "\uf0e6",
    "\uf0e7",
    "\uf0e8",

    # Left square bracket pieces
    "\uf0e9",
    "\uf0ea",
    "\uf0eb",

    # Left brace pieces
    "\uf0ec",
    "\uf0ed",
    "\uf0ee",

    # Right parenthesis pieces
    "\uf0f6",
    "\uf0f7",
    "\uf0f8",

    # Right square bracket pieces
    "\uf0f9",
    "\uf0fa",
    "\uf0fb",

    # Right brace pieces
    "\uf0fc",
    "\uf0fd",
    "\uf0fe",

    # Arrow construction pieces
    "\uf0bd",
    "\uf0be",

	"\uf8e6",

	"\uf8e7",

	"\uf8eb",
	"\uf8ec",
	"\uf8ed",

	"\uf8ee",
	"\uf8ef",
	"\uf8f0",

	"\uf8f1",
	"\uf8f3",

	"\uf8f6",
	"\uf8f7",
	"\uf8f8",

	"\uf8f9",
	"\uf8fa",
	"\uf8fb",

	"\uf8fc",
	"\uf8fe",
	}

SYMBOLIC_MARK_FONTS = {
    "Wingdings",
    "Wingdings2",
    "Wingdings-Regular",
}