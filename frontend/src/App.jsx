
import {
    Navigate,
    Route,
    Routes
} from "react-router-dom";

import { useEffect } from "react";

import { Toaster } from "react-hot-toast";


// ==========================================
// EXISTING PAGES
// ==========================================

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
import CollectionPage from "./pages/CollectionPage";


// ==========================================
// COMPONENTS
// ==========================================

import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import LoadingSpinner from "./components/LoadingSpinner";

import AIShoppingChat from "./components/AIShoppingChat";


// ==========================================
// STORES
// ==========================================

import { useUserStore } from "./stores/useUserStore";
import { useCartStore } from "./stores/useCartStore";
import { useWishlistStore } from "./stores/useWishlistStore";
import { useCategoryStore } from "./stores/useCategoryStore";


function App() {

    const {
        user,
        checkAuth,
        checkingAuth
    } = useUserStore();

    const {
        getCartItems
    } = useCartStore();

    const {
        getWishlist
    } = useWishlistStore();

    const {
        fetchCategories,
        loaded: categoriesLoaded
    } = useCategoryStore();


    // ======================================
    // INITIAL AUTHENTICATION
    // ======================================

    useEffect(() => {

        checkAuth();

    }, [checkAuth]);


    // ======================================
    // LOAD PRODUCT CATEGORIES
    // ======================================

    useEffect(() => {

        fetchCategories();

    }, [fetchCategories]);


    // ======================================
    // LOAD CUSTOMER DATA
    // ======================================

    useEffect(() => {

        if (!user) return;

        getCartItems();

        getWishlist();

    }, [
        getCartItems,
        getWishlist,
        user
    ]);


    if (checkingAuth || !categoriesLoaded) {

        return <LoadingSpinner />;

    }


    // ======================================
    // CUSTOMER AI ACCESS
    // ======================================

    const showShoppingAI =
        !user ||
        user.role === "customer";

    // Changing the key creates a new chatbot
    // instance when the account changes.
    const chatSessionKey = user

        ? `customer-${
            user._id ||
            user.id ||
            user.email
        }`

        : "guest-session";


    return (

        <div className="flex min-h-screen flex-col">

            <Navbar />

            <main className="flex-1">

                <Routes>

                    {/* PUBLIC ROUTES */}

                    <Route
                        path="/"
                        element={<HomePage />}
                    />

                    <Route
                        path="/category/:category"
                        element={<CategoryPage />}
                    />

                    <Route
                        path="/search"
                        element={<SearchPage />}
                    />

                    <Route
                        path="/product/:id"
                        element={<ProductDetailPage />}
                    />

                    <Route
                        path="/collections/:type"
                        element={<CollectionPage />}
                    />


                    {/* GUEST ONLY ROUTES */}

                    <Route

                        path="/signup"

                        element={
                            !user
                                ? <SignUpPage />
                                : <Navigate to="/" />
                        }

                    />

                    <Route

                        path="/login"

                        element={
                            !user
                                ? <LoginPage />
                                : <Navigate to="/" />
                        }

                    />


                    {/* WISHLIST */}

                    <Route
                        path="/wishlist"
                        element={<WishlistPage />}
                    />


                    {/* CUSTOMER ROUTES */}

                    <Route

                        path="/cart"

                        element={
                            user
                                ? <CartPage />
                                : <Navigate to="/login" />
                        }

                    />

                    <Route

                        path="/orders"

                        element={
                            user
                                ? <OrdersPage />
                                : <Navigate to="/login" />
                        }

                    />

                    <Route

                        path="/profile"

                        element={
                            user
                                ? <ProfilePage />
                                : <Navigate to="/login" />
                        }

                    />

                    <Route

                        path="/purchase-success"

                        element={
                            user
                                ? <PurchaseSuccessPage />
                                : <Navigate to="/login" />
                        }

                    />

                    <Route

                        path="/purchase-cancel"

                        element={
                            user
                                ? <PurchaseCancelPage />
                                : <Navigate to="/login" />
                        }

                    />


                    {/* ROLE PROTECTED DASHBOARDS */}

                    <Route

                        path="/vendor-dashboard"

                        element={
                            user?.role === "vendor"
                                ? <VendorPage />
                                : <Navigate to="/login" />
                        }

                    />

                    <Route

                        path="/secret-dashboard"

                        element={
                            user?.role === "admin"
                                ? <AdminPage />
                                : <Navigate to="/login" />
                        }

                    />


                    {/* FALLBACK ROUTE */}

                    <Route
                        path="*"
                        element={<Navigate to="/" />}
                    />

                </Routes>

            </main>


            <Footer />


            {/* WARDROBE AI SHOPPING ASSISTANT */}

            {showShoppingAI && (

                <AIShoppingChat

                    key={chatSessionKey}

                    user={user}

                />

            )}


            <Toaster

                position="top-center"

                toastOptions={{

                    className: "text-sm font-medium",

                    style: {
                        borderRadius: "10px"
                    }

                }}

            />

        </div>

    );

}

export default App;
