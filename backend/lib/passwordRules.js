// one place for the password policy, used by signup, vendor signup and change password
export const PASSWORD_RULES = [
	{ test: (p) => p.length >= 8, label: "at least 8 characters" },
	{ test: (p) => /[A-Z]/.test(p), label: "one capital letter" },
	{ test: (p) => /[a-z]/.test(p), label: "one small letter" },
	{ test: (p) => /\d/.test(p), label: "one number" },
	{ test: (p) => /[^A-Za-z0-9\s]/.test(p), label: "one special character (e.g. @ # $ !)" },
];

// null if the password is fine, otherwise a message listing what's missing
export const passwordError = (password = "") => {
	const missing = PASSWORD_RULES.filter((r) => !r.test(password)).map((r) => r.label);
	return missing.length ? `Password needs ${missing.join(", ")}` : null;
};