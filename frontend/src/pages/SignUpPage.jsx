import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader, ShoppingBag, Store, X } from "lucide-react";
import toast from "react-hot-toast";
import { PASSWORD_RULES, isStrongPassword } from "../lib/passwordRules";
import { useUserStore } from "../stores/useUserStore";
import AuthLayout from "../components/AuthLayout";
import PasswordInput from "../components/PasswordInput";
import GoogleLogin from "../components/GoogleLogin";

const fields = [
	{ id: "name", label: "Full name", type: "text", autoComplete: "name", placeholder: "John Doe" },
	{ id: "email", label: "Email address", type: "email", autoComplete: "email", placeholder: "you@example.com" },
	{ id: "password", label: "Password", type: "password", autoComplete: "new-password", placeholder: "••••••••" },
	{
		id: "confirmPassword",
		label: "Confirm password",
		type: "password",
		autoComplete: "new-password",
		placeholder: "••••••••",
	},
];

const SignUpPage = () => {
	const [accountType, setAccountType] = useState("customer"); // "customer" or "vendor"
	const [formData, setFormData] = useState({
		name: "",
		email: "",
		password: "",
		confirmPassword: "",
	});

	const { signup, vendorSignup, loading } = useUserStore();

	const handleSubmit = (e) => {
		e.preventDefault();
		if (!isStrongPassword(formData.password)) {
			return toast.error("Please choose a stronger password");
		}
		if (accountType === "vendor") {
			vendorSignup(formData);
		} else {
			signup(formData);
		}
	};

	return (
		<AuthLayout
			title='Create your account'
			subtitle='Join thousands of happy customers and sellers.'
			footer={
				<>
					Already have an account?{" "}
					<Link to='/login' className='font-semibold text-brand-600 hover:text-brand-700'>
						Log in
					</Link>
				</>
			}
		>
			{/* Account Type Selector */}
			<div className='mb-6 grid grid-cols-2 gap-2 rounded-xl bg-gray-100 p-1.5'>
				<button
					type='button'
					onClick={() => setAccountType("customer")}
					className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition ${
						accountType === "customer"
							? "bg-white text-brand-700 shadow-sm"
							: "text-gray-600 hover:text-gray-900"
					}`}
				>
					<ShoppingBag size={15} />
					Customer Account
				</button>
				<button
					type='button'
					onClick={() => setAccountType("vendor")}
					className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition ${
						accountType === "vendor"
							? "bg-white text-emerald-700 shadow-sm"
							: "text-gray-600 hover:text-gray-900"
					}`}
				>
					<Store size={15} />
					Vendor (Seller)
				</button>
			</div>

			<form onSubmit={handleSubmit} className='space-y-4'>
				{fields.map((field) => {
					const Field = field.type === "password" ? PasswordInput : "input";
					return (
						<div key={field.id}>
							<label htmlFor={field.id} className='label'>
								{field.label}
							</label>
							<Field
								id={field.id}
								type={field.type}
								autoComplete={field.autoComplete}
								required
								value={formData[field.id]}
								onChange={(e) => setFormData({ ...formData, [field.id]: e.target.value })}
								className='input'
								placeholder={field.placeholder}
							/>
							{field.id === "password" && formData.password && (
								<ul className='mt-2 space-y-1'>
									{PASSWORD_RULES.map((rule) => {
										const ok = rule.test(formData.password);
										return (
											<li
												key={rule.label}
												className={`flex items-center gap-1.5 text-xs ${ok ? "text-emerald-600" : "text-gray-500"}`}
											>
												{ok ? <Check size={13} /> : <X size={13} />}
												{rule.label}
											</li>
										);
									})}
								</ul>
							)}
							{field.id === "confirmPassword" && formData.confirmPassword && (
								<p
									className={`mt-2 flex items-center gap-1.5 text-xs ${
										formData.confirmPassword === formData.password ? "text-emerald-600" : "text-red-600"
									}`}
								>
									{formData.confirmPassword === formData.password ? (
										<>
											<Check size={13} /> Passwords match
										</>
									) : (
										<>
											<X size={13} /> Passwords don't match
										</>
									)}
								</p>
							)}
						</div>
					);
				})}

				<button
					type='submit'
					className={`w-full py-3 ${
						accountType === "vendor"
							? "btn-primary bg-emerald-600 hover:bg-emerald-700 ring-emerald-500"
							: "btn-primary"
					}`}
					disabled={loading}
				>
					{loading ? (
						<>
							<Loader className='h-5 w-5 animate-spin' aria-hidden='true' />
							Creating {accountType === "vendor" ? "seller" : "customer"} account...
						</>
					) : (
						`Create ${accountType === "vendor" ? "Vendor" : "Customer"} Account`
					)}
				</button>
			</form>
			<GoogleLogin />
		</AuthLayout>
	);
};

export default SignUpPage;
