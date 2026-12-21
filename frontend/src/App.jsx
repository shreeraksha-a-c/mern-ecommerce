import { Navigate, Route, Routes } from "react-router-dom";
import { useEffect } from "react";
import { Toaster } from "react-hot-toast";

import HomePage from "./pages/HomePage";
import SignUpPage from "./pages/SignUpPage";
import LoginPage from "./pages/LoginPage";
import AdminPage from "./pages/AdminPage";
import CategoryPage from "./pages/CategoryPage";
import SearchPage from "./pages/SearchPage";
import CartPage from "./pages/CartPage";
import PurchaseSuccessPage from "./pages/PurchaseSuccessPage";
import PurchaseCancelPage from "./pages/PurchaseCancelPage";
import ProductDetailPage from "./pages/ProductDetailPage";
import WishlistPage from "./pages/WishlistPage";
import OrdersPage from "./pages/OrdersPage";
import ProfilePage from "./pages/ProfilePage";
import VendorPage from "./pages/VendorPage";

import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import LoadingSpinner from "./components/LoadingSpinner";
import CollectionPage from "./pages/CollectionPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import SupportPage from "./pages/SupportPage";
import DialogHost from "./components/DialogHost";
import LoadingOverlay from "./components/LoadingOverlay";
import PriceAlerts from "./components/PriceAlerts";

import { useUserStore } from "./stores/useUserStore";
import { useCartStore } from "./stores/useCartStore";
import { useWishlistStore } from "./stores/useWishlistStore";
import { useCategoryStore } from "./stores/useCategoryStore";

function App() {
	const { user, checkAuth, checkingAuth } = useUserStore();
	const { getCartItems } = useCartStore();
	const { getWishlist } = useWishlistStore();
	const { fetchCategories, loaded: categoriesLoaded } = useCategoryStore();

	useEffect(() => {
		checkAuth();
	}, [checkAuth]);

	useEffect(() => {
		fetchCategories();
	}, [fetchCategories]);

	useEffect(() => {
		if (!user) return;

		getCartItems();
		getWishlist();
	}, [getCartItems, getWishlist, user]);

	//if (checkingAuth) return <LoadingSpinner />;
	if (checkingAuth || !categoriesLoaded) return <LoadingSpinner />;

	return (
		<div className='flex min-h-screen flex-col'>
			<Navbar />
			{/* Cart price-change monitoring */}
			{user?.role === "customer" && <PriceAlerts userId={user._id} />}
			<main className='flex-1'>
				<Routes>
					{/* Public Routes */}
					<Route path='/' element={<HomePage />} />
					<Route path='/category/:category' element={<CategoryPage />} />
					<Route path='/search' element={<SearchPage />} />
					<Route path='/product/:id' element={<ProductDetailPage />} />
					<Route path='/collections/:type' element={<CollectionPage />} />

					{/* Guest Only Routes */}
					<Route path='/signup' element={!user ? <SignUpPage /> : <Navigate to='/' />} />
					<Route path='/login' element={!user ? <LoginPage /> : <Navigate to='/' />} />

					<Route path='/wishlist' element={<WishlistPage />} />
					<Route path='/cart' element={user ? <CartPage /> : <Navigate to='/login' />} />
					<Route path='/orders' element={user ? <OrdersPage /> : <Navigate to='/login' />} />
					<Route
						path='/support'
						element={!user ? <Navigate to='/login' /> : user.role === "admin" ? <Navigate to='/secret-dashboard' /> : <SupportPage />}
					/>
					<Route path='/profile' element={user ? <ProfilePage /> : <Navigate to='/login' />} />
					<Route
						path='/purchase-success'
						element={user ? <PurchaseSuccessPage /> : <Navigate to='/login' />}
					/>
					<Route
						path='/purchase-cancel'
						element={user ? <PurchaseCancelPage /> : <Navigate to='/login' />}
					/>

					{/* Role Protected Dashboards */}
					<Route
						path='/vendor-dashboard'
						element={user?.role === "vendor" ? <VendorPage /> : <Navigate to='/login' />}
					/>
					<Route
						path='/secret-dashboard'
						element={user?.role === "admin" ? <AdminPage /> : <Navigate to='/login' />}
					/>

					<Route path='/forgot-password' element={!user ? <ForgotPasswordPage /> : <Navigate to='/' />} />
					<Route path='/reset-password/:token' element={<ResetPasswordPage />} />

					{/* Catch-all Fallback */}
					<Route path='*' element={<Navigate to='/' />} />
				</Routes>
			</main>
			<Footer />
			<Toaster
				position='top-center'
				toastOptions={{ className: "text-sm font-medium", style: { borderRadius: "10px" } }}
			/>
			<DialogHost />
			<LoadingOverlay />
		</div>
	);
}

export default App;
