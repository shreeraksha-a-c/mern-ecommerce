import { useEffect } from "react";
import { Navigate, useParams } from "react-router-dom";
import { Award, Sparkles, TrendingUp } from "lucide-react";
import { useProductStore } from "../stores/useProductStore";
import ProductCard from "../components/ProductCard";

const COLLECTIONS = {
    featured: {
		title: "Featured",
		subtitle: "Handpicked by our team",
		icon: Sparkles,
		iconClass: "text-brand-600",
		empty: "No featured products yet.",
	},
	trending: {
		title: "Trending now",
		subtitle: "Selling much faster this week than last week",
		icon: TrendingUp,
		iconClass: "text-rose-600",
		empty: "Nothing is trending right now. Check back soon.",
	},
	bestsellers: {
		title: "Bestsellers",
		subtitle: "Our most-bought products in the last 30 days",
		icon: Award,
		iconClass: "text-amber-500",
		empty: "No bestsellers yet.",
	},
};

const CollectionPage = () => {
	const { type } = useParams();
	const { products, trending, bestsellers, fetchFeaturedProducts, fetchTrending, fetchBestsellers } = useProductStore();

	useEffect(() => {
		if (type === "featured") fetchFeaturedProducts();
		if (type === "trending") fetchTrending();
		if (type === "bestsellers") fetchBestsellers();
	}, [type, fetchFeaturedProducts, fetchTrending, fetchBestsellers]);

	const c = COLLECTIONS[type];
	if (!c) return <Navigate to='/' />;
	const items = { featured: products, trending, bestsellers }[type];

	return (
		<div className='mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8'>
			<div className='flex items-center gap-2'>
				<c.icon size={24} className={c.iconClass} />
				<h1 className='text-2xl font-medium text-gray-900 sm:text-3xl'>{c.title}</h1>
			</div>
			<p className='mt-1 text-sm text-gray-600'>{c.subtitle}</p>

			{items.length === 0 ? (
				<p className='mt-12 text-center text-sm text-gray-500'>{c.empty}</p>
			) : (
				<div className='mt-8 grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 lg:grid-cols-4'>
					{items.map((product) => (
						<ProductCard key={product._id} product={product} />
					))}
				</div>
			)}
		</div>
	);
};

export default CollectionPage;