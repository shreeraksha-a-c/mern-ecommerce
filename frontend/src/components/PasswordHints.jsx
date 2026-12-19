import { Check, X } from "lucide-react";
import { PASSWORD_RULES } from "../lib/passwordRules";

// live checklist of the password rules - each turns green when met
export const PasswordChecklist = ({ password }) =>
	password ? (
		<ul className='mt-2 space-y-1'>
			{PASSWORD_RULES.map((rule) => {
				const ok = rule.test(password);
				return (
					<li key={rule.label} className={`flex items-center gap-1.5 text-xs ${ok ? "text-emerald-600" : "text-gray-500"}`}>
						{ok ? <Check size={13} /> : <X size={13} />}
						{rule.label}
					</li>
				);
			})}
		</ul>
	) : null;

// "Passwords match" / "don't match" under a confirm field
export const PasswordMatch = ({ password, confirm }) =>
	confirm ? (
		<p className={`mt-2 flex items-center gap-1.5 text-xs ${confirm === password ? "text-emerald-600" : "text-red-600"}`}>
			{confirm === password ? <Check size={13} /> : <X size={13} />}
			{confirm === password ? "Passwords match" : "Passwords don't match"}
		</p>
	) : null;