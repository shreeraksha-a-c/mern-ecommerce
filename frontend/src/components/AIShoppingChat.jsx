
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
    ArrowUpRight
} from "lucide-react";

import { Link } from "react-router-dom";

import axios from "../lib/axios";


// ==========================================
// INITIAL WELCOME MESSAGE
// ==========================================

const createWelcomeMessage = () => ({
    role: "assistant",
    text:
        "Hi! I'm your Wardrobe AI Stylist. " +
        "I can help you discover outfits, find products " +
        "within your budget and explore styles that suit you. " +
        "What are you shopping for today?"
});


const SUGGESTED_QUESTIONS = [
    "Casual outfits for men under ₹1500",
    "Comfortable cotton dresses",
    "Winter jackets for kids"
];


const formatPrice = (price) => {

    return new Intl.NumberFormat(
        "en-IN",
        {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 2
        }
    ).format(Number(price));

};


// ==========================================
// CHATBOT COMPONENT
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

    const messagesEndRef = useRef(null);

    const inputRef = useRef(null);

    const requestRef = useRef(null);

    const requestVersionRef = useRef(0);

    const busyRef = useRef(false);


    // ======================================
    // CANCEL REQUEST ON COMPONENT UNMOUNT
    // ======================================

    useEffect(() => {

        return () => {

            requestVersionRef.current += 1;

            requestRef.current?.abort();

        };

    }, []);


    // ======================================
    // AUTOMATIC MESSAGE SCROLLING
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
    // FOCUS INPUT WHEN CHAT OPENS
    // ======================================

    useEffect(() => {

        if (isOpen && !loading) {

            inputRef.current?.focus();

        }

    }, [isOpen, loading]);


    // ======================================
    // LOADING EXPERIENCE
    // ======================================

    useEffect(() => {

        if (!loading) return;

        setLoadingText(
            "Finding your perfect match..."
        );

        const timer = setTimeout(() => {

            setLoadingText(
                "Preparing your recommendations..."
            );

        }, 2500);

        const secondTimer = setTimeout(() => {

            setLoadingText(
                "Almost ready. Thanks for waiting..."
            );

        }, 6000);

        return () => {

            clearTimeout(timer);

            clearTimeout(secondTimer);

        };

    }, [loading]);


    // ======================================
    // START A FRESH CHAT
    // ======================================

    const startNewChat = () => {

        requestVersionRef.current += 1;

        requestRef.current?.abort();

        requestRef.current = null;

        busyRef.current = false;

        setMessages([
            createWelcomeMessage()
        ]);

        setQuestion("");

        setLoading(false);

    };


    // ======================================
    // SEND CUSTOMER QUESTION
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

        setMessages(prev => [

            ...prev,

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

            // Ignore responses from an old chat.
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

                throw new Error(
                    "Invalid AI response."
                );

            }

            setMessages(prev => [

                ...prev,

                {
                    role: "assistant",

                    text: data.answer,

                    products: data.products || [],

                    fallback: data.fallback || false,

                    recommendationType:
                        data.recommendation_type,

                    totalPrice:
                        data.total_price ?? null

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
                    "You've sent several questions recently. " +
                    "Please wait a moment before continuing.";

            } else if (
                error.code === "ECONNABORTED" ||
                error.response?.status === 504
            ) {

                errorMessage =
                    "My styling service is taking longer " +
                    "than usual. Try asking a more specific question.";

            } else if (
                typeof error.response?.data?.message === "string"
            ) {

                errorMessage =
                    error.response.data.message;

            }

            setMessages(prev => [

                ...prev,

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
    // CHATBOT INTERFACE
    // ======================================

    return (

        <>

            {/* FLOATING AI BUTTON */}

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

                title="Wardrobe AI Stylist"

                className="
                    fixed bottom-6 right-6 z-50
                    flex h-14 w-14 items-center
                    justify-center rounded-full
                    bg-brand-600 text-white shadow-xl
                    transition hover:scale-105
                "

            >

                {isOpen
                    ? <X size={25} />
                    : <Sparkles size={25} />
                }

            </button>


            {/* CHAT WINDOW */}

            {isOpen && (

                <section

                    aria-label="Wardrobe AI Stylist"

                    className="
                        fixed bottom-24 right-4 z-50
                        flex h-[580px] w-[390px]
                        max-h-[calc(100dvh-120px)]
                        max-w-[calc(100vw-32px)]
                        flex-col overflow-hidden
                        rounded-2xl border border-gray-200
                        bg-white shadow-2xl
                        sm:right-6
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


                    {/* ACCOUNT STATUS */}

                    <div className="
                        border-b bg-white px-4 py-2
                        text-xs text-gray-500
                    ">

                        {user
                            ? "Personal shopping session"
                            : "Guest mode · Temporary chat"
                        }

                    </div>


                    {/* MESSAGE AREA */}

                    <div

                        role="log"

                        aria-live="polite"

                        className="
                            flex-1 space-y-4
                            overflow-y-auto bg-gray-50 p-4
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
                                    max-w-[92%]
                                    break-words rounded-xl
                                    px-3 py-3 text-sm
                                    ${
                                        message.role === "user"

                                            ? "bg-brand-600 text-white"

                                            : "border bg-white text-gray-800"
                                    }
                                `}>

                                    <p className="
                                        whitespace-pre-wrap
                                        leading-relaxed
                                    ">

                                        {message.text}

                                    </p>


                                    {/* FALLBACK INDICATOR */}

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

                                                <Link

                                                    key={product.productId}

                                                    to={`/product/${product.productId}`}

                                                    onClick={() =>
                                                        setIsOpen(false)
                                                    }

                                                    className="
                                                        flex items-center gap-3
                                                        rounded-lg border
                                                        bg-gray-50 p-2
                                                        text-gray-800
                                                        transition
                                                        hover:border-brand-500
                                                        hover:bg-white
                                                    "

                                                >

                                                    {product.image ? (

                                                        <img

                                                            src={product.image}

                                                            alt={product.name}

                                                            loading="lazy"

                                                            className="
                                                                h-20 w-16 shrink-0
                                                                rounded-md
                                                                object-cover
                                                            "

                                                        />

                                                    ) : (

                                                        <div className="
                                                            flex h-20 w-16
                                                            shrink-0 items-center
                                                            justify-center
                                                            rounded-md bg-gray-200
                                                        ">

                                                            <ShoppingBag size={22} />

                                                        </div>

                                                    )}

                                                    <div className="
                                                        min-w-0 flex-1
                                                    ">

                                                        <p className="
                                                            text-sm font-semibold
                                                            leading-snug
                                                        ">

                                                            {product.name}

                                                        </p>

                                                        <p className="
                                                            mt-1 font-bold
                                                            text-brand-600
                                                        ">

                                                            {formatPrice(
                                                                product.price
                                                            )}

                                                        </p>

                                                        <p className={`
                                                            mt-1 text-xs
                                                            ${
                                                                product.stock > 0
                                                                    ? "text-green-600"
                                                                    : "text-gray-500"
                                                            }
                                                        `}>

                                                            {product.stock > 0
                                                                ? "In stock"
                                                                : "Out of stock"
                                                            }

                                                        </p>

                                                    </div>

                                                    <ArrowUpRight

                                                        size={15}

                                                        className="
                                                            shrink-0
                                                            text-gray-400
                                                        "

                                                    />

                                                </Link>

                                            ))}

                                        </div>

                                    )}


                                    {/* VERIFIED OUTFIT TOTAL */}

                                    {message.recommendationType === "outfit" &&
                                        message.totalPrice != null && (

                                        <div className="
                                            mt-3 flex items-center
                                            justify-between
                                            rounded-lg bg-gray-100 p-3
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

                                </div>

                            </div>

                        ))}


                        {/* QUICK SHOPPING QUESTIONS */}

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

                                        type="button"

                                        key={item}

                                        onClick={() =>
                                            sendQuestion(item)
                                        }

                                        className="
                                            block w-full rounded-lg
                                            border border-gray-200
                                            bg-white px-3 py-2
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


                        {/* LOADING STATE */}

                        {loading && (

                            <div className="
                                flex items-center gap-2
                                rounded-xl border
                                bg-white p-3
                                text-sm text-gray-500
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


                    {/* INPUT AREA */}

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

                        <button

                            type="submit"

                            disabled={
                                loading || !question.trim()
                            }

                            aria-label="Send message"

                            className="
                                flex h-11 w-11 shrink-0
                                items-center justify-center
                                rounded-full bg-brand-600
                                text-white
                                disabled:opacity-50
                            "

                        >

                            {loading

                                ? <Loader2
                                    size={19}
                                    className="animate-spin"
                                />

                                : <Send size={19} />

                            }

                        </button>

                    </form>


                    {/* FOOTER NOTE */}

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
