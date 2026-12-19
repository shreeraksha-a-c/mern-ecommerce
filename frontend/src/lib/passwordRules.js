export const PASSWORD_RULES = [
	{ test: (p) => p.length >= 8, label: "At least 8 characters" },
	{ test: (p) => /[A-Z]/.test(p), label: "One capital letter (A-Z)" },
	{ test: (p) => /[a-z]/.test(p), label: "One small letter (a-z)" },
	{ test: (p) => /\d/.test(p), label: "One number (0-9)" },
	{ test: (p) => /[^A-Za-z0-9\s]/.test(p), label: "One special character (@ # $ ! ...)" },
];

export const isStrongPassword = (p = "") => PASSWORD_RULES.every((r) => r.test(p));