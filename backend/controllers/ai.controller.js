
const getAIServiceURL = () =>
    (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000")
        .replace(/\/+$/, "");


// ==========================================
// CUSTOMER AI SHOPPING ASSISTANT
// ==========================================

export const askCustomerAI = async (req, res) => {

    const started = Date.now();

    try {

        const {
            query,
            category,
            gender,
            min_price,
            max_price
        } = req.body || {};

        // Validate customer input.
        if (
            typeof query !== "string" ||
            !query.trim() ||
            query.length > 1000
        ) {

            return res.status(400).json({
                success: false,
                message: "Please enter a valid shopping question.",
                products: []
            });

        }

        // Validate price filters.
        for (const price of [min_price, max_price]) {

            if (
                price != null &&
                (
                    typeof price !== "number" ||
                    !Number.isFinite(price) ||
                    price < 0
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message: "Please enter a valid budget.",
                    products: []
                });

            }

        }

        if (
            min_price != null &&
            max_price != null &&
            min_price > max_price
        ) {

            return res.status(400).json({
                success: false,
                message: "Minimum price cannot exceed maximum price.",
                products: []
            });

        }

        // Validate optional text filters.
        for (const value of [category, gender]) {

            if (
                value != null &&
                (
                    typeof value !== "string" ||
                    value.length > 100
                )
            ) {

                return res.status(400).json({
                    success: false,
                    message: "Invalid shopping filter.",
                    products: []
                });

            }

        }

        // Forward the question to FastAPI.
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
                    in_stock: true
                }),

                signal: AbortSignal.timeout(15000)
            }
        );

        const data = await response.json();

        // Handle Python service errors.
        if (!response.ok || !data.success) {

            return res.status(
                response.status === 400 ? 400 :
                response.status === 429 ? 429 :
                response.status === 503 ? 503 : 502
            ).json({

                success: false,

                message:
                    data.message ||
                    "Wardrobe AI is temporarily unavailable.",

                products: []

            });

        }

        console.log(
            `Wardrobe AI response completed in ${
                Date.now() - started
            }ms`
        );

        return res.status(200).json({

            success: true,

            assistant: "Wardrobe AI Stylist",

            answer: data.answer,

            products: data.products || [],

            count: data.count || 0,

            fallback: data.fallback || false,

            cache_hit: data.cache_hit || false,

            recommendation_type:
                data.recommendation_type || "alternatives",

            total_price: data.total_price ?? null,

            preferences: data.preferences || {},

            timings: data.timings || {},

            rag_enabled: data.rag_enabled || false

        });

    } catch (error) {

        console.error(
            "Customer AI proxy error:",
            error.name,
            error.message
        );

        const timedOut =
            error.name === "TimeoutError" ||
            error.name === "AbortError";

        return res.status(timedOut ? 504 : 503).json({

            success: false,

            message: timedOut
                ? "My styling service is taking longer than usual. Please try a more specific question."
                : "Wardrobe AI is temporarily unavailable. Please try again shortly.",

            products: []

        });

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

        const data = await response.json();

        if (!response.ok) {

            return res.status(503).json({
                success: false,
                status: "unavailable"
            });

        }

        return res.status(200).json({
            success: true,
            ...data
        });

    } catch (error) {

        return res.status(503).json({

            success: false,

            status: "unavailable",

            message: "Wardrobe AI service is not running."

        });

    }

};
