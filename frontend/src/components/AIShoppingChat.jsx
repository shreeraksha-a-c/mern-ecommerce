
import {
    useState,
    useEffect,
    useRef
} from "react";

import {
    X,
    Send,
    Sparkles,
    Loader2,
    Plus,
    ShoppingBag,
    ArrowUpRight,
    Square,
    Copy,
    Check
} from "lucide-react";

import { Link } from "react-router-dom";

import axios from "../lib/axios";


const createWelcomeMessage = () => ({
    role: "assistant",
    text:
        "Hi! I'm your Wardrobe's AI Stylist. " +
        "I can help you discover outfits, find products " +
        "within your budget and explore styles that suit you. " +
        "What are you shopping for today?"
});


const SUGGESTED_QUESTIONS = [
    "Show men's clothing under ₹1500",
    "Comfortable cotton dresses",
    "Casual outfit for men under ₹2000",
    "Winter outfits for kids"
];


const formatPrice = (price) =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 0,
        maximumFractionDigits: 2
    }).format(Number(price));


const getGenderLabel = (product) => {

    if (product.genderLabel) {
        return product.genderLabel;
    }

    const genders = Array.isArray(product.genders)
        ? product.genders
        : product.genders
            ? [product.genders]
            : [];

    if (
        genders.includes("men") &&
        genders.includes("women") &&
        genders.length === 2
    ) {
        return "Men and women";
    }

    return genders
        .map(gender =>
            gender.charAt(0).toUpperCase() +
            gender.slice(1)
        )
        .join(", ");
};


// ==========================================
// PRODUCT CARD
// ==========================================

const ProductCard = ({ product, onNavigate }) => {

    const [imageFailed, setImageFailed] =
        useState(false);

    const genderLabel = getGenderLabel(product);

    return (
        <Link
            to={`/product/${product.productId}`}
            onClick={onNavigate}
            className="
                flex items-center gap-3 rounded-xl
                border border-gray-200 bg-white p-2.5
                text-gray-800 transition
                hover:border-brand-500 hover:shadow-sm
            "
        >

            {product.image && !imageFailed ? (
                <img
                    src={product.image}
                    alt={product.name}
                    loading="lazy"
                    onError={() => setImageFailed(true)}
                    className="
                        h-24 w-[72px] shrink-0
                        rounded-lg object-cover
                    "
                />
            ) : (
                <div className="
                    flex h-24 w-[72px] shrink-0
                    items-center justify-center
                    rounded-lg bg-gray-100
                    text-gray-400
                ">
                    <ShoppingBag size={24} />
                </div>
            )}

            <div className="min-w-0 flex-1">

                <p className="
                    text-sm font-semibold leading-snug
                ">
                    {product.name}
                </p>

                <p className="
                    mt-1 font-bold text-brand-600
                ">
                    {formatPrice(product.price)}
                </p>

                {genderLabel && (
                    <span className="
                        mt-1 inline-block rounded-md
                        bg-gray-100 px-2 py-0.5
                        text-[10px] font-medium
                        text-gray-600
                    ">
                        {genderLabel}
                    </span>
                )}

                <p className={`
                    mt-1 text-xs
                    ${product.stock > 0
                        ? "text-green-600"
                        : "text-gray-500"}
                `}>
                    {product.stock > 0
                        ? "In stock"
                        : "Out of stock"}
                </p>

            </div>

            <ArrowUpRight
                size={15}
                className="shrink-0 text-gray-400"
            />

        </Link>
    );
};


// ==========================================
// MAIN CHATBOT
// ==========================================

const AIShoppingChat = ({ user }) => {

    const [isOpen, setIsOpen] = useState(false);

    const [question, setQuestion] = useState("");

    const [loading, setLoading] = useState(false);

    const [messages, setMessages] = useState([
        createWelcomeMessage()
    ]);

    const [loadingText, setLoadingText] = useState(
        "Finding your perfect match..."
    );

    const [copiedIndex, setCopiedIndex] =
        useState(null);

    const messagesEndRef = useRef(null);
    const inputRef = useRef(null);
    const requestRef = useRef(null);
    const requestVersionRef = useRef(0);
    const busyRef = useRef(false);
    const copyTimerRef = useRef(null);


    // ======================================
    // COMPONENT CLEANUP
    // ======================================

    useEffect(() => {

        return () => {

            requestVersionRef.current += 1;

            requestRef.current?.abort();

            clearTimeout(copyTimerRef.current);

        };

    }, []);


    // ======================================
    // AUTO SCROLL
    // ======================================

    useEffect(() => {

        if (isOpen) {

            messagesEndRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "end"
            });

        }

    }, [messages, loading, isOpen]);


    // ======================================
    // INPUT FOCUS
    // ======================================

    useEffect(() => {

        if (isOpen && !loading) {

            inputRef.current?.focus();

        }

    }, [isOpen, loading]);


    // ======================================
    // LOADING FEEDBACK
    // ======================================

    useEffect(() => {

        if (!loading) return;

        setLoadingText(
            "Finding your perfect match..."
        );

        const timer = setTimeout(() => {

            setLoadingText(
                "Checking styles and availability..."
            );

        }, 2500);

        const secondTimer = setTimeout(() => {

            setLoadingText(
                "Preparing your recommendations..."
            );

        }, 6000);

        return () => {

            clearTimeout(timer);
            clearTimeout(secondTimer);

        };

    }, [loading]);


    // ======================================
    // ESCAPE KEY
    // ======================================

    useEffect(() => {

        if (!isOpen) return;

        const handleKeyDown = (event) => {

            if (event.key === "Escape") {

                setIsOpen(false);

            }

        };

        window.addEventListener(
            "keydown",
            handleKeyDown
        );

        return () => {

            window.removeEventListener(
                "keydown",
                handleKeyDown
            );

        };

    }, [isOpen]);


    // ======================================
    // CANCEL ACTIVE REQUEST
    // ======================================

    const cancelRequest = () => {

        requestVersionRef.current += 1;

        requestRef.current?.abort();

        requestRef.current = null;

        busyRef.current = false;

        setLoading(false);

    };


    // ======================================
    // STOP GENERATION
    // ======================================

    const stopGeneration = () => {

        cancelRequest();

        setMessages(previous => [
            ...previous,
            {
                role: "assistant",
                text:
                    "Request stopped. You can ask " +
                    "another shopping question whenever " +
                    "you're ready."
            }
        ]);

    };


    // ======================================
    // NEW CHAT
    // ======================================

    const startNewChat = () => {

        cancelRequest();

        clearTimeout(copyTimerRef.current);

        setCopiedIndex(null);

        setMessages([
            createWelcomeMessage()
        ]);

        setQuestion("");

    };


    // ======================================
    // COPY RESPONSE
    // ======================================

    const copyResponse = async (text, index) => {

        try {

            await navigator.clipboard.writeText(text);

            setCopiedIndex(index);

            clearTimeout(copyTimerRef.current);

            copyTimerRef.current = setTimeout(() => {

                setCopiedIndex(null);

            }, 1800);

        } catch (error) {

            console.error("Unable to copy response.");

        }

    };


    // ======================================
    // SEND QUESTION
    // ======================================

    const sendQuestion = async (text) => {

        const userQuestion = text.trim();

        if (
            !userQuestion ||
            userQuestion.length > 1000 ||
            busyRef.current
        ) {
            return;
        }

        busyRef.current = true;

        const requestVersion =
            ++requestVersionRef.current;

        const controller = new AbortController();

        requestRef.current = controller;

        setMessages(previous => [
            ...previous,
            {
                role: "user",
                text: userQuestion
            }
        ]);

        setQuestion("");
        setLoading(true);

        try {

            const response = await axios.post(
                "/ai/customer/ask",
                {
                    query: userQuestion,
                    in_stock: true
                },
                {
                    signal: controller.signal,
                    timeout: 18000
                }
            );

            if (
                controller.signal.aborted ||
                requestVersion !==
                    requestVersionRef.current
            ) {
                return;
            }

            const data = response.data;

            if (
                !data.success ||
                typeof data.answer !== "string"
            ) {
                throw new Error("Invalid AI response.");
            }

            setMessages(previous => [
                ...previous,
                {
                    role: "assistant",
                    text: data.answer,
                    products: Array.isArray(data.products)
                        ? data.products
                        : [],
                    fallback: Boolean(data.fallback),
                    recommendationType:
                        data.recommendation_type,
                    totalPrice: data.total_price ?? null
                }
            ]);

        } catch (error) {

            if (
                controller.signal.aborted ||
                error.code === "ERR_CANCELED" ||
                requestVersion !==
                    requestVersionRef.current
            ) {
                return;
            }

            let errorMessage =
                "I'm temporarily unable to connect. " +
                "Please try again shortly.";

            if (error.response?.status === 429) {

                errorMessage =
                    "You've sent several questions " +
                    "recently. Please wait a moment.";

            } else if (
                error.code === "ECONNABORTED" ||
                error.response?.status === 504
            ) {

                errorMessage =
                    "My styling service is taking " +
                    "longer than usual. Try asking " +
                    "a more specific question.";

            } else if (
                typeof error.response?.data?.message
                === "string"
            ) {

                errorMessage =
                    error.response.data.message;

            }

            setMessages(previous => [
                ...previous,
                {
                    role: "assistant",
                    text: errorMessage,
                    error: true
                }
            ]);

        } finally {

            if (
                requestVersion ===
                    requestVersionRef.current
            ) {

                busyRef.current = false;

                requestRef.current = null;

                setLoading(false);

            }

        }

    };


    const handleSubmit = (event) => {

        event.preventDefault();

        sendQuestion(question);

    };


    // ======================================
    // USER INTERFACE
    // ======================================

    return (
        <>

            {/* FLOATING CHAT BUTTON */}

            <button
                type="button"
                onClick={() =>
                    setIsOpen(previous => !previous)
                }
                aria-label={
                    isOpen
                        ? "Close Wardrobe AI"
                        : "Open Wardrobe AI"
                }
                aria-expanded={isOpen}
                title="Wardrobe's AI Stylist"
                className="
                    fixed bottom-6 right-6 z-50
                    flex h-14 w-14 items-center
                    justify-center rounded-full
                    bg-brand-600 text-white
                    shadow-xl transition
                    hover:scale-105
                "
            >
                {isOpen
                    ? <X size={25} />
                    : <Sparkles size={25} />}
            </button>


            {isOpen && (

                <section
                    aria-label="Wardrobe AI Stylist"
                    className="
                        fixed bottom-24 right-4 z-50
                        flex h-[600px] w-[400px]
                        max-h-[calc(100dvh-120px)]
                        max-w-[calc(100vw-32px)]
                        flex-col overflow-hidden
                        rounded-2xl border
                        border-gray-200 bg-white
                        shadow-2xl sm:right-6
                    "
                >

                    {/* HEADER */}

                    <div className="
                        flex items-center justify-between
                        bg-brand-600 px-4 py-4 text-white
                    ">

                        <div className="
                            flex min-w-0 items-center gap-3
                        ">

                            <Sparkles
                                size={24}
                                className="shrink-0"
                            />

                            <div>

                                <h3 className="font-semibold">
                                    Wardrobe AI Stylist
                                </h3>

                                <p className="
                                    text-xs text-white/80
                                ">
                                    Your personal shopping assistant
                                </p>

                            </div>

                        </div>

                        <div className="
                            flex items-center gap-2
                        ">

                            <button
                                type="button"
                                onClick={startNewChat}
                                title="New Chat"
                                aria-label="Start new chat"
                                className="
                                    rounded-lg p-1.5
                                    hover:bg-white/20
                                "
                            >
                                <Plus size={21} />
                            </button>

                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                aria-label="Close chatbot"
                                className="
                                    rounded-lg p-1.5
                                    hover:bg-white/20
                                "
                            >
                                <X size={21} />
                            </button>

                        </div>

                    </div>


                    {/* SESSION STATUS */}

                    <div className="
                        flex items-center gap-2
                        border-b bg-white px-4 py-2
                        text-xs text-gray-500
                    ">

                        <span className="
                            h-2 w-2 rounded-full
                            bg-green-500
                        " />

                        {user
                            ? "Personal shopping session"
                            : "Guest mode · Temporary chat"}

                    </div>


                    {/* MESSAGE AREA */}

                    <div
                        role="log"
                        aria-live="polite"
                        className="
                            min-h-0 flex-1 space-y-4
                            overflow-y-auto
                            bg-gray-50 p-4
                        "
                    >

                        {messages.map((message, index) => (

                            <div
                                key={index}
                                className={`flex ${
                                    message.role === "user"
                                        ? "justify-end"
                                        : "justify-start"
                                }`}
                            >

                                <div className={`
                                    max-w-[94%] break-words
                                    rounded-2xl px-3 py-3
                                    text-sm
                                    ${message.role === "user"
                                        ? "bg-brand-600 text-white"
                                        : "border bg-white text-gray-800"}
                                `}>

                                    <p className="
                                        whitespace-pre-wrap
                                        leading-relaxed
                                    ">
                                        {message.text}
                                    </p>


                                    {/* FALLBACK STATUS */}

                                    {message.fallback && (

                                        <p className="
                                            mt-2 text-xs
                                            text-gray-500
                                        ">
                                            Catalog-based suggestions
                                        </p>

                                    )}


                                    {/* PRODUCT CARDS */}

                                    {message.products?.length > 0 && (

                                        <div className="
                                            mt-3 space-y-2
                                        ">

                                            {message.products.map(product => (

                                                <ProductCard
                                                    key={product.productId}
                                                    product={product}
                                                    onNavigate={() =>
                                                        setIsOpen(false)
                                                    }
                                                />

                                            ))}

                                        </div>

                                    )}


                                    {/* VERIFIED OUTFIT TOTAL */}

                                    {message.recommendationType === "outfit" &&
                                        message.totalPrice != null && (

                                        <div className="
                                            mt-3 flex items-center
                                            justify-between
                                            rounded-xl bg-gray-100
                                            p-3
                                        ">

                                            <span className="font-medium">
                                                Outfit total
                                            </span>

                                            <span className="
                                                font-bold text-brand-600
                                            ">
                                                {formatPrice(
                                                    message.totalPrice
                                                )}
                                            </span>

                                        </div>

                                    )}


                                    {/* COPY ANSWER */}

                                    {message.role === "assistant" &&
                                        index > 0 &&
                                        !message.error && (

                                        <div className="
                                            mt-2 flex justify-end
                                        ">

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    copyResponse(
                                                        message.text,
                                                        index
                                                    )
                                                }
                                                title="Copy response"
                                                aria-label="Copy response"
                                                className="
                                                    rounded-md p-1.5
                                                    text-gray-400
                                                    hover:bg-gray-100
                                                    hover:text-gray-700
                                                "
                                            >
                                                {copiedIndex === index
                                                    ? <Check size={15} />
                                                    : <Copy size={15} />}
                                            </button>

                                        </div>

                                    )}

                                </div>

                            </div>

                        ))}


                        {/* SUGGESTED QUESTIONS */}

                        {messages.length === 1 && !loading && (

                            <div className="space-y-2">

                                <p className="
                                    text-xs font-medium
                                    text-gray-500
                                ">
                                    Try asking
                                </p>

                                {SUGGESTED_QUESTIONS.map(item => (

                                    <button
                                        key={item}
                                        type="button"
                                        onClick={() => sendQuestion(item)}
                                        className="
                                            block w-full rounded-xl
                                            border border-gray-200
                                            bg-white px-3 py-2.5
                                            text-left text-xs
                                            text-gray-700 transition
                                            hover:border-brand-500
                                            hover:text-brand-600
                                        "
                                    >
                                        {item}
                                    </button>

                                ))}

                            </div>

                        )}


                        {/* LOADING INDICATOR */}

                        {loading && (

                            <div className="
                                flex items-center gap-2
                                rounded-xl border bg-white
                                p-3 text-sm text-gray-500
                            ">

                                <Loader2
                                    size={18}
                                    className="
                                        shrink-0 animate-spin
                                        text-brand-600
                                    "
                                />

                                {loadingText}

                            </div>

                        )}

                        <div ref={messagesEndRef} />

                    </div>


                    {/* INPUT */}

                    <form
                        onSubmit={handleSubmit}
                        className="
                            flex items-center gap-2
                            border-t bg-white p-3
                        "
                    >

                        <input
                            ref={inputRef}
                            value={question}
                            onChange={event =>
                                setQuestion(event.target.value)
                            }
                            maxLength={1000}
                            disabled={loading}
                            aria-label="Shopping question"
                            placeholder="Ask about outfits or products..."
                            className="
                                min-w-0 flex-1 rounded-full
                                border px-4 py-3 text-sm
                                outline-none
                                focus:border-brand-500
                                disabled:bg-gray-50
                            "
                        />

                        {loading ? (

                            <button
                                type="button"
                                onClick={stopGeneration}
                                title="Stop generation"
                                aria-label="Stop generation"
                                className="
                                    flex h-11 w-11 shrink-0
                                    items-center justify-center
                                    rounded-full bg-brand-600
                                    text-white
                                "
                            >
                                <Square
                                    size={16}
                                    fill="currentColor"
                                />
                            </button>

                        ) : (

                            <button
                                type="submit"
                                disabled={!question.trim()}
                                aria-label="Send message"
                                className="
                                    flex h-11 w-11 shrink-0
                                    items-center justify-center
                                    rounded-full bg-brand-600
                                    text-white disabled:opacity-50
                                "
                            >
                                <Send size={19} />
                            </button>

                        )}

                    </form>


                    {/* FOOTER */}

                    <div className="
                        bg-white px-3 pb-2
                        text-center text-[10px]
                        text-gray-400
                    ">
                        AI recommendations may vary.
                        Check product details before purchasing.
                    </div>

                </section>

            )}

        </>
    );
};

export default AIShoppingChat;
