import { useState } from "react";
import { X } from "lucide-react";
import GenderPicker, { normalizeGenders } from "./GenderPicker";

const EditProductModal = ({ product, onClose, onSave }) => {
	const [price, setPrice] = useState(String(product.price));
	const [stock, setStock] = useState(String(product.stock ?? 0));
	const [genders, setGenders] = useState(normalizeGenders(product.genders));
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [image, setImage] = useState(null); // new image as a data URL; null = unchanged
	const [name, setName] = useState(product.name ?? "");
	const [description, setDescription] = useState(product.description ?? "");

	const handleImageChange = (e) => {
		const file = e.target.files[0];
		if (!file) return;
		if (file.size > 5 * 1024 * 1024) {
			return setError("Image must be under 5 MB");
		}
		setError("");
		const reader = new FileReader();
		reader.onloadend = () => setImage(reader.result);
		reader.readAsDataURL(file);
	};

	const handleSubmit = async (e) => {
		e.preventDefault();
		if (!name.trim() || !description.trim()) {
			return setError("Title and description can't be empty");
		}
		const priceNum = Number(price);
		const stockNum = Number(stock);
		if (price.trim() === "" || Number.isNaN(priceNum) || priceNum < 0) {
			return setError("Price must be a number, 0 or more");
		}
		if (stock.trim() === "" || !Number.isInteger(stockNum) || stockNum < 0) {
			return setError("Stock must be a whole number, 0 or more");
		}
		if (genders.length === 0) {
			return setError("Pick at least one gender");
		}
		setError("");
		setSaving(true);
		const ok = await onSave({
			name: name.trim(),
			description: description.trim(),
			price: priceNum,
			stock: stockNum,
			genders,
			...(image && { image }),
		});
		setSaving(false);
		if (ok) onClose();
	};

	return (
		<div className='fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'>
			<div className='card w-full max-w-md p-6 max-h-[90vh] overflow-y-auto'>
				<div className='flex items-center justify-between border-b pb-3'>
					<h3 className='text-lg font-bold text-gray-900'>Edit product</h3>
					<button onClick={onClose} className='text-gray-400 hover:text-gray-600'>
						<X size={18} />
					</button>
				</div>
				<p className='mt-3 truncate text-sm text-gray-600'>{product.name}</p>

				<form onSubmit={handleSubmit} className='mt-4 space-y-4'>
					<div>
						<label className='label'>Image</label>
						<div className='flex items-center gap-4'>
							<img
								src={image || product.image}
								alt={product.name}
								className='h-20 w-20 rounded-lg border border-gray-200 object-cover'
							/>
							<label className='btn-secondary cursor-pointer text-xs'>
								Change image
								<input type='file' accept='image/*' onChange={handleImageChange} className='hidden' />
							</label>
						</div>
						{image && <p className='mt-1 text-xs text-gray-500'>New image will be uploaded when you save</p>}
					</div>
										<div>
						<label className='label'>Title</label>
						<input type='text' value={name} onChange={(e) => setName(e.target.value)} className='input' />
					</div>
					<div>
						<label className='label'>Description</label>
						<textarea
							rows={3}
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							className='input'
						/>
					</div>
					<div>
						<label className='label'>Price (₹)</label>
						<input
							type='number'
							min='0'
							step='0.01'
							value={price}
							onChange={(e) => setPrice(e.target.value)}
							className='input'
						/>
					</div>
					<div>
						<label className='label'>Stock</label>
						<input
							type='number'
							min='0'
							step='1'
							value={stock}
							onChange={(e) => setStock(e.target.value)}
							className='input'
						/>
					</div>
					<GenderPicker value={genders} onChange={setGenders} />
					{error && <p className='text-sm text-red-600'>{error}</p>}
					<div className='flex justify-end gap-3 border-t pt-4'>
						<button type='button' onClick={onClose} className='btn-secondary'>
							Cancel
						</button>
						<button type='submit' disabled={saving} className='btn-primary'>
							{saving ? "Saving..." : "Save"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
};
export default EditProductModal;