import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader, MailCheck } from "lucide-react";
import toast from "react-hot-toast";
import axios from "../lib/axios";
import AuthLayout from "../components/AuthLayout";

const ForgotPasswordPage = () => {
	const [email, setEmail] = useState("");
	const [loading, setLoading] = useState(false);
	const [sent, setSent] = useState(false);

	const handleSubmit = async (e) => {
		e.preventDefault();
		setLoading(true);
		try {
			await axios.post("/auth/forgot-password", { email });
			setSent(true);
		} catch (error) {
			toast.error(error.response?.data?.message || "Something went wrong. Please try again.");
		} finally {
			setLoading(false);
		}
	};

	return (
		<AuthLayout
			title='Forgot your password?'
			subtitle="Enter your account's email and we'll send you a link to reset it."
			footer={
				<>
					Remembered it?{" "}
					<Link to='/login' className='font-semibold text-brand-600 hover:text-brand-700'>
						Back to log in
					</Link>
				</>
			}
		>
			{sent ? (
				<div className='rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-800'>
					<MailCheck className='mb-2 h-6 w-6' />
					If an account exists for <strong>{email}</strong>, we've sent a reset link. It expires in 15 minutes - check
					your spam folder too.
				</div>
			) : (
				<form onSubmit={handleSubmit} className='space-y-4'>
					<div>
						<label htmlFor='email' className='label'>
							Email address
						</label>
						<input
							id='email'
							type='email'
							autoComplete='email'
							required
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							className='input'
							placeholder='you@example.com'
						/>
					</div>
					<button type='submit' className='btn-primary w-full py-3' disabled={loading}>
						{loading && <Loader className='h-4 w-4 animate-spin' />}
						Send reset link
					</button>
				</form>
			)}
		</AuthLayout>
	);
};

export default ForgotPasswordPage;