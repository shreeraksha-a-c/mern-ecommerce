
const getAIServiceURL = () =>
    (
        process.env.AI_SERVICE_URL ||
        "http://127.0.0.1:8000"
    ).replace(/\/+$/, "");


// ==========================================
// CUSTOMER AI SHOPPING ASSISTANT
// ==========================================

export const askCustomerAI = async (req, res) => {

    const {
        query,
        category,
        gender,
        min_price,
        max_price,
        history = [],
        previous_products = [],
        previous_total = null,
        context = {}
    } = req.body || {};


    // ======================================
    // ERROR RESPONSE HELPER
    // ======================================

    const fail = (status, message) => {

        return res.status(status).json({
            success: false,
            message,
            products: []
        });

    };


    // ======================================
    // VALIDATE CUSTOMER QUESTION
    // ======================================

    if (
        typeof query !== "string" ||
        !query.trim() ||
        query.length > 1000
    ) {

        return fail(
            400,
            "Please enter a valid shopping question."
        );

    }


    // ======================================
    // VALIDATE BUDGET FILTERS
    // ======================================

    if (
        [min_price, max_price, previous_total].some(
            price =>
                price != null &&
                (
                    typeof price !== "number" ||
                    !Number.isFinite(price) ||
                    price < 0
                )
        )
    ) {

        return fail(
            400,
            "Invalid budget."
        );

    }

    if (
        min_price != null &&
        max_price != null &&
        min_price > max_price
    ) {

        return fail(
            400,
            "Minimum price cannot exceed maximum price."
        );

    }


    // ======================================
    // VALIDATE SHOPPING FILTERS
    // ======================================

    if (
        [category, gender].some(
            value =>
                value != null &&
                (
                    typeof value !== "string" ||
                    value.length > 100
                )
        )
    ) {

        return fail(
            400,
            "Invalid shopping filter."
        );

    }


    // ======================================
    // VALIDATE CONVERSATION CONTEXT
    // ======================================

    if (
        !Array.isArray(history) ||
        !Array.isArray(previous_products)
    ) {

        return fail(
            400,
            "Invalid conversation context."
        );

    }


    // ======================================
    // SANITIZE CONVERSATION HISTORY
    // ======================================

    // Forward only the eight most recent messages.
    // Limit message length to control processing time.

    const safeHistory = history
        .slice(-8)
        .filter(message =>

            message &&
            ["user", "assistant"].includes(message.role) &&
            typeof message.text === "string"

        )
        .map(message => ({

            role: message.role,

            text: message.text.slice(0, 1000)

        }));


    // ======================================
    // SANITIZE PREVIOUS RECOMMENDATIONS
    // ======================================

    // Previous product information is used to
    // understand cheaper and alternative requests.

    const safeProducts = previous_products
        .slice(0, 5)
        .filter(product =>

            product &&
            typeof product.productId === "string" &&
            product.productId.length <= 100 &&
            typeof product.price === "number" &&
            Number.isFinite(product.price) &&
            product.price >= 0

        )
        .map(product => ({

            productId: product.productId,

            price: product.price

        }));


    // ======================================
    // SANITIZE SHOPPING CONTEXT
    // ======================================

    const safeContext =
        typeof context?.query === "string"
            ? {
                query: context.query.slice(0, 1000)
            }
            : {};


    // ======================================
    // FORWARD REQUEST TO FASTAPI
    // ======================================

    try {

        const response = await fetch(

            `${getAIServiceURL()}/customer/ask`,

            {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({

                    query: query.trim(),

                    category,

                    gender,

                    min_price,

                    max_price,

                    in_stock: true,

                    history: safeHistory,

                    previous_products: safeProducts,

                    previous_total,

                    context: safeContext,

                    // Prevent conversational responses
                    // from entering the shared cache.
                    private_session: true

                }),

                signal: AbortSignal.timeout(15000)

            }

        );


        // ==================================
        // PROCESS FASTAPI RESPONSE
        // ==================================

        const data = await response.json();

        if (
            !response.ok ||
            !data.success ||
            typeof data.answer !== "string"
        ) {

            return fail(

                [400, 429, 503].includes(response.status)
                    ? response.status
                    : 502,

                typeof data.message === "string"
                    ? data.message
                    : "Wardrobe AI is temporarily unavailable."

            );

        }


        // ==================================
        // RETURN SHOPPING RECOMMENDATION
        // ==================================

        return res.json(data);


    } catch (error) {


        // ==================================
        // HANDLE TIMEOUTS AND SERVICE ERRORS
        // ==================================

        const timeout = [
            "TimeoutError",
            "AbortError"
        ].includes(error.name);

        return fail(

            timeout ? 504 : 503,

            timeout
                ? "My styling service is taking longer than usual."
                : "Wardrobe AI is temporarily unavailable."

        );

    }

};


// ==========================================
// AI SERVICE HEALTH CHECK
// ==========================================

export const checkAIHealth = async (req, res) => {

    try {

        const response = await fetch(

            `${getAIServiceURL()}/health`,

            {

                signal: AbortSignal.timeout(5000)

            }

        );

        if (!response.ok) {

            throw new Error("Unavailable");

        }

        return res.json({

            success: true,

            ...await response.json()

        });

    } catch {

        return res.status(503).json({

            success: false,

            status: "unavailable",

            message: "Wardrobe AI service is not running."

        });

    }

};
