
import { useRef } from "react";
import {
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    ChevronRight,
    X
} from "lucide-react";

import { useCartStore } from "../stores/useCartStore";
import { useCurrencyStore } from "../stores/useCurrencyStore";

const CartPriceNotice = () => {

    const dialogRef = useRef(null);

    const priceChanges = useCartStore(
        state => state.priceChanges
    );

    const cart = useCartStore(
        state => state.cart
    );

    const { formatPrice } = useCurrencyStore();

    // Get alerts for products currently in the cart
    const alerts = cart
        .filter(item => priceChanges?.[item._id])
        .map(item => ({
            ...priceChanges[item._id],
            id: item._id,
            name: item.name
        }));

    // Hide banner when there are no alerts
    if (alerts.length === 0) return null;

    return (
        <>
            {/* HORIZONTAL WARNING BANNER */}

            <div className="mb-4 flex flex-wrap items-center
                            justify-between gap-3 rounded-md
                            border border-amber-300 bg-amber-50
                            px-4 py-2.5">

                <div className="flex flex-1 items-center gap-2">

                    <AlertTriangle
                        size={20}
                        className="shrink-0 text-amber-600"
                    />

                    <p className="text-sm font-medium text-gray-800">

                        Prices have changed for {alerts.length}{" "}
                        {alerts.length === 1 ? "item" : "items"}{" "}
                        in your cart.

                    </p>

                </div>

                <button
                    type="button"
                    onClick={() => dialogRef.current?.showModal()}
                    className="flex shrink-0 items-center gap-1
                               whitespace-nowrap text-sm
                               font-medium text-blue-600
                               hover:underline"
                >
                    View details
                    <ChevronRight size={16} />
                </button>

            </div>


            {/* PRICE ALERT DETAILS POPUP */}

            <dialog
                ref={dialogRef}
                aria-labelledby="price-alert-title"
                className="m-auto w-[95%] max-w-3xl
                           max-h-[85vh] overflow-y-auto
                           rounded-xl bg-white p-0
                           shadow-2xl backdrop:bg-black/50"
                onClick={event => {
                    if (event.target === event.currentTarget) {
                        dialogRef.current?.close();
                    }
                }}
            >

                {/* POPUP HEADER */}

                <div className="flex items-center
                                justify-between border-b
                                px-5 py-4">

                    <div className="flex items-center gap-2">

                        <AlertTriangle
                            size={22}
                            className="text-amber-600"
                        />

                        <h2
                            id="price-alert-title"
                            className="text-lg font-semibold
                                       text-gray-900"
                        >
                            Cart Price Alerts
                        </h2>

                    </div>

                    <button
                        type="button"
                        aria-label="Close price alerts"
                        onClick={() => dialogRef.current?.close()}
                        className="rounded-full p-2 text-gray-500
                                   hover:bg-gray-100"
                    >
                        <X size={20} />
                    </button>

                </div>


                {/* PRODUCT DETAILS TABLE */}

                <div className="overflow-x-auto px-5 py-4">

                    <table className="w-full text-left text-sm">

                        <thead className="bg-gray-50 text-gray-600">

                            <tr>
                                <th className="px-3 py-3">
                                    Product
                                </th>

                                <th className="px-3 py-3">
                                    Previous Price
                                </th>

                                <th className="px-3 py-3">
                                    Current Price
                                </th>

                                <th className="px-3 py-3">
                                    Price Change
                                </th>
                            </tr>

                        </thead>

                        <tbody>

                            {alerts.map(alert => {

                                const isDecrease =
                                    alert.newPrice < alert.oldPrice;

                                const difference = Math.abs(
                                    alert.newPrice - alert.oldPrice
                                );

                                return (

                                    <tr
                                        key={alert.id}
                                        className="border-b border-gray-100"
                                    >

                                        <td className="px-3 py-4
                                                       font-medium
                                                       text-gray-900">
                                            {alert.name}
                                        </td>

                                        <td className="whitespace-nowrap
                                                       px-3 py-4
                                                       text-gray-500">
                                            {formatPrice(alert.oldPrice)}
                                        </td>

                                        <td className="whitespace-nowrap
                                                       px-3 py-4
                                                       font-semibold
                                                       text-gray-900">
                                            {formatPrice(alert.newPrice)}
                                        </td>

                                        <td className="px-3 py-4">

                                            <div className={`flex
                                                items-center gap-1
                                                whitespace-nowrap
                                                font-medium ${
                                                isDecrease
                                                    ? "text-green-600"
                                                    : "text-red-600"
                                            }`}>

                                                {isDecrease
                                                    ? <ArrowDown size={16} />
                                                    : <ArrowUp size={16} />
                                                }

                                                {formatPrice(difference)}

                                            </div>

                                            <p className="mt-1 text-xs
                                                          text-gray-500">

                                                {isDecrease
                                                    ? "Decreased"
                                                    : "Increased"}

                                            </p>

                                        </td>

                                    </tr>

                                );

                            })}

                        </tbody>

                    </table>

                </div>


                {/* POPUP FOOTER */}

                <div className="flex items-center
                                justify-between gap-4
                                border-t px-5 py-3">

                    <p className="text-xs text-gray-500">
                        All prices shown are per item.
                    </p>

                    <button
                        type="button"
                        onClick={() => dialogRef.current?.close()}
                        className="rounded-md bg-gray-900
                                   px-5 py-2 text-sm
                                   font-medium text-white
                                   hover:bg-gray-800"
                    >
                        Close
                    </button>

                </div>

            </dialog>

        </>
    );
};

export default CartPriceNotice;
