
import { useEffect } from "react";
import { toast } from "react-hot-toast";
import axios from "../lib/axios";
import { useCurrencyStore } from "../stores/useCurrencyStore";
import { useCartStore } from "../stores/useCartStore";

const PriceAlerts = ({ userId }) => {

    useEffect(() => {

        // Clear previous customer's alerts
        useCartStore.setState({ priceChanges: {} });

        // Do not monitor prices for guests
        if (!userId) return;

        // Separate storage for each customer
        const storageKey =
            `wardrobe-cart-prices-${userId}`;

        const historyKey =
            `wardrobe-price-history-${userId}`;

        let active = true;
        let checking = false;

        const checkPrices = async () => {

            if (!active || checking) return;

            checking = true;

            try {

                // Fetch latest cart prices from backend
                const response = await axios.get("/cart/prices");

                if (!active) return;

                const products = response.data;

                // Retrieve previously observed prices
                const oldPrices = JSON.parse(
                    localStorage.getItem(storageKey) || "{}"
                );

                // Retrieve previously detected alerts
                const history = JSON.parse(
                    localStorage.getItem(historyKey) || "{}"
                );

                const newPrices = {};
                const priceChanges = {};

                // Existing currency formatting
                const currencyStore =
                    useCurrencyStore.getState();

                const formatPrice = (price) =>
                    typeof currencyStore.formatPrice === "function"
                        ? currencyStore.formatPrice(price)
                        : Number(price).toFixed(2);

                // Compare previous and current prices
                products.forEach((product) => {

                    const id = product._id;
                    const oldPrice = oldPrices[id];
                    const newPrice = Number(product.price);

                    newPrices[id] = newPrice;

                    // Preserve existing alerts
                    if (history[id]) {
                        priceChanges[id] = history[id];
                    }

                    // First observation: record price only
                    if (oldPrice === undefined) return;

                    // No price change
                    if (Number(oldPrice) === newPrice) return;

                    // Store details for the cart warning banner
                    priceChanges[id] = {
                        name: product.name,
                        oldPrice: Number(oldPrice),
                        newPrice
                    };

                    // Price decrease notification
                    if (newPrice < oldPrice) {

                        toast.success(
                            `Price dropped! ${product.name}: ` +
                            `${formatPrice(oldPrice)} to ` +
                            `${formatPrice(newPrice)}. ` +
                            `Save ${formatPrice(oldPrice - newPrice)} per item!`,
                            {
                                duration: 7000,
                                id: `price-${id}`
                            }
                        );

                    }

                    // Price increase notification
                    else if (newPrice > oldPrice) {

                        toast(
                            `Price increased! ${product.name}: ` +
                            `${formatPrice(oldPrice)} to ` +
                            `${formatPrice(newPrice)}`,
                            {
                                icon: "⚠️",
                                duration: 7000,
                                id: `price-${id}`
                            }
                        );

                    }

                });

                // Update cart store and recalculate totals
                useCartStore.getState().updateCartPrices(
                    products,
                    priceChanges
                );

                // Save latest observed prices
                localStorage.setItem(
                    storageKey,
                    JSON.stringify(newPrices)
                );

                // Save persistent alert history
                localStorage.setItem(
                    historyKey,
                    JSON.stringify(priceChanges)
                );

                // Debugging: verify banner receives alerts
                console.log("Cart price alerts:", priceChanges);

            } catch (error) {

                console.error(
                    "Price alert check failed:",
                    error.message
                );

            } finally {

                checking = false;

            }
        };

        // Check immediately after login
        checkPrices();

        // Repeat every 30 seconds
        const interval = setInterval(
            checkPrices,
            30000
        );

        // Stop monitoring after logout
        return () => {

            active = false;
            clearInterval(interval);

        };

    }, [userId]);

    return null;
};

export default PriceAlerts;
