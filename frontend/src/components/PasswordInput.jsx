import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

// password field with a show/hide eye button; accepts the same props as a normal <input>
const PasswordInput = ({ className = "input", ...props }) => {
	const [visible, setVisible] = useState(false);

	return (
		<div className='relative'>
			<input {...props} type={visible ? "text" : "password"} className={`${className} pr-10`} />
			<button
				type='button'
				onClick={() => setVisible((v) => !v)}
				aria-label={visible ? "Hide password" : "Show password"}
				className='absolute inset-y-0 right-0 flex items-center px-3 text-gray-400 hover:text-gray-700'
			>
				{visible ? <EyeOff size={18} /> : <Eye size={18} />}
			</button>
		</div>
	);
};

export default PasswordInput;