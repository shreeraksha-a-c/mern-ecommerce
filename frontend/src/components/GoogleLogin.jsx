
import axios from "../lib/axios";

const GoogleLogin = () => {
    const error = new URLSearchParams(
        window.location.search
    ).get("google");

    return (
        <div className="mt-4">
            <p className="text-center text-gray-500 mb-3">
                OR
            </p>

            <a
                href={`${axios.defaults.baseURL}/auth/google`}
                className="flex items-center justify-center
                gap-3 border rounded-lg p-3 w-full
                hover:bg-gray-100 text-gray-800 bg-white"
            >
                <span className="font-bold text-blue-600">
                    G
                </span>

                Continue with Google
            </a>

            {error && (
                <p className="text-red-500 text-sm mt-2">
                    {error === "existing"
                        ? "Account already exists. Use email login."
                        : "Google login failed. Please try again."}
                </p>
            )}
        </div>
    );
};

export default GoogleLogin;
