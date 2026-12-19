import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Loader } from "lucide-react";
import toast from "react-hot-toast";
import axios from "../lib/axios";
import AuthLayout from "../components/AuthLayout";
import PasswordInput from "../components/PasswordInput";
import { PasswordChecklist, PasswordMatch } from "../components/PasswordHints";
import { isStrongPassword } from "../lib/passwordRules";

const ResetPasswordPage = () => {
	const { token } = useParams();
	const navigate = useNavigate();
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [loading, setLoading] = useState(false);

	const handleSubmit = async (e) => {
		e.preventDefault();
		if (!isStrongPassword(password)) return toast.error("Please choose a stronger password");
		if (password !== confirm) return toast.error("Passwords don't match");

		setLoading(true);
		try {
			const res = await axios.post(`/auth/reset-password/${token}`, { password });
			toast.success(res.data.message);
			navigate("/login");
		} catch (error) {
			toast.error(error.response?.data?.message || "Could not reset your password");
		} finally {
			setLoading(false);
		}
	};

	return (
		<AuthLayout
			title='Set a new password'
			subtitle='Choose a strong password you have not used before.'
			footer={
				<>
					Link expired?{" "}
					<Link to='/forgot-password' className='font-semibold text-brand-600 hover:text-brand-700'>
						Request a new one
					</Link>
				</>
			}
		>
			<form onSubmit={handleSubmit} className='space-y-4'>
				<div>
					<label htmlFor='password' className='label'>
						New password
					</label>
					<PasswordInput
						id='password'
						required
						autoComplete='new-password'
						placeholder='••••••••'
						value={password}
						onChange={(e) => setPassword(e.target.value)}
					/>
					<PasswordChecklist password={password} />
				</div>
				<div>
					<label htmlFor='confirmPassword' className='label'>
						Confirm new password
					</label>
					<PasswordInput
						id='confirmPassword'
						required
						autoComplete='new-password'
						placeholder='••••••••'
						value={confirm}
						onChange={(e) => setConfirm(e.target.value)}
					/>
					<PasswordMatch password={password} confirm={confirm} />
				</div>
				<button type='submit' className='btn-primary w-full py-3' disabled={loading}>
					{loading && <Loader className='h-4 w-4 animate-spin' />}
					Update password
				</button>
			</form>
		</AuthLayout>
	);
};

export default ResetPasswordPage;