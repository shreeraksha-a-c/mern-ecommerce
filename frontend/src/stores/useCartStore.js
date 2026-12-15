
import { create } from "zustand";
import axios from "../lib/axios";
import { toast } from "react-hot-toast";

export const useCartStore = create((set, get) => ({

    cart: [],
    coupon: null,
    total: 0,
    subtotal: 0,
    isCouponApplied: false,

    // NEW: Cart price-change alerts
    priceChanges: {},

    // NEW: Update prices and cart totals
    updateCartPrices: (products, priceChanges) => {

        const latestPrices = Object.fromEntries(
            products.map(product => [
                product._id,
                Number(product.price)
            ])
        );

        set(state => ({

            priceChanges,

            cart: state.cart.map(item => ({
                ...item,
                price: latestPrices[item._id] ?? item.price
            }))

        }));

        get().calculateTotals();
    },

    getMyCoupon: async () => {
        try {
            const response = await axios.get("/coupons");
            set({ coupon: response.data });
        } catch (error) {
            console.error("Error fetching coupon:", error);
        }
    },

    applyCoupon: async (code) => {
        try {
            const response = await axios.post(
                "/coupons/validate",
                { code }
            );

            set({
                coupon: response.data,
                isCouponApplied: true
            });

            get().calculateTotals();

            toast.success("Coupon applied successfully");

        } catch (error) {

            toast.error(
                error.response?.data?.message ||
                "Failed to apply coupon"
            );
        }
    },

    removeCoupon: () => {

        set({
            coupon: null,
            isCouponApplied: false
        });

        get().calculateTotals();

        toast.success("Coupon removed");
    },

    getCartItems: async () => {
        try {

            const res = await axios.get("/cart");

            set({ cart: res.data });

            get().calculateTotals();

        } catch (error) {

            set({ cart: [] });

            toast.error(
                error.response?.data?.message ||
                "An error occurred"
            );
        }
    },

    clearCart: async () => {

        try {

            await axios.delete("/cart");

        } catch (error) {

            console.error(
                "Error clearing server cart:",
                error
            );
        }

        set({
            cart: [],
            coupon: null,
            isCouponApplied: false,
            total: 0,
            subtotal: 0,
            priceChanges: {}
        });
    },

    addToCart: async (product) => {

        try {

            await axios.post("/cart", {
                productId: product._id
            });

            toast.success("Product added to cart");

            set((prevState) => {

                const existingItem = prevState.cart.find(
                    item => item._id === product._id
                );

                const newCart = existingItem

                    ? prevState.cart.map(item =>
                        item._id === product._id
                            ? {
                                ...item,
                                quantity: item.quantity + 1
                            }
                            : item
                    )

                    : [
                        ...prevState.cart,
                        {
                            ...product,
                            quantity: 1
                        }
                    ];

                return { cart: newCart };

            });

            get().calculateTotals();

        } catch (error) {

            toast.error(
                error.response?.data?.message ||
                "An error occurred"
            );
        }
    },

    removeFromCart: async (productId) => {

        await axios.delete("/cart", {
            data: { productId }
        });

        set(prevState => {

            const priceChanges = {
                ...prevState.priceChanges
            };

            delete priceChanges[productId];

            return {

                cart: prevState.cart.filter(
                    item => item._id !== productId
                ),

                priceChanges

            };

        });

        get().calculateTotals();
    },

    updateQuantity: async (productId, quantity) => {

        if (quantity === 0) {
            get().removeFromCart(productId);
            return;
        }

        await axios.put(
            `/cart/${productId}`,
            { quantity }
        );

        set(prevState => ({

            cart: prevState.cart.map(item =>

                item._id === productId
                    ? { ...item, quantity }
                    : item

            )

        }));

        get().calculateTotals();
    },

    calculateTotals: () => {

        const { cart, coupon } = get();

        const subtotal = cart.reduce(
            (sum, item) =>
                sum + item.price * item.quantity,
            0
        );

        let total = subtotal;

        if (coupon) {

            const discount =
                subtotal *
                (coupon.discountPercentage / 100);

            total = subtotal - discount;
        }

        set({ subtotal, total });
    },

}));
