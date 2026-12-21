import { redis } from "../lib/redis.js";
import User from "../models/user.model.js";
import jwt from "jsonwebtoken";
import { passwordError } from "../lib/passwordRules.js";
import crypto from "crypto";
import { sendMail } from "../lib/mailer.js";
import { sendWelcomeEmail, sendPasswordChangedEmail, sendAccountDeletedEmail } from "../lib/accountEmails.js";
import Product from "../models/product.model.js";
import cloudinary from "../lib/cloudinary.js";
import { scheduleMatching } from "../lib/matcher.js";

const generateTokens = (userId) => {
	const accessToken = jwt.sign({ userId }, process.env.ACCESS_TOKEN_SECRET, {
		expiresIn: "15m",
	});

	const refreshToken = jwt.sign({ userId }, process.env.REFRESH_TOKEN_SECRET, {
		expiresIn: "7d",
	});

	return { accessToken, refreshToken };
};

const storeRefreshToken = async (userId, refreshToken) => {
	await redis.set(`refresh_token:${userId}`, refreshToken, "EX", 7 * 24 * 60 * 60); // 7days
};

const setCookies = (res, accessToken, refreshToken) => {
	res.cookie("accessToken", accessToken, {
		httpOnly: true, // prevent XSS attacks, cross site scripting attack
		secure: process.env.NODE_ENV === "production",
		sameSite: "strict", // prevents CSRF attack, cross-site request forgery attack
		maxAge: 15 * 60 * 1000, // 15 minutes
	});
	res.cookie("refreshToken", refreshToken, {
		httpOnly: true, // prevent XSS attacks, cross site scripting attack
		secure: process.env.NODE_ENV === "production",
		sameSite: "strict", // prevents CSRF attack, cross-site request forgery attack
		maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
	});
};

export const signup = async (req, res) => {
	const { email, password, name } = req.body;
	try {
		const pwError = passwordError(password);
		if (pwError) return res.status(400).json({ message: pwError });
		const userExists = await User.findOne({ email });

		if (userExists) {
			return res.status(400).json({ message: "User already exists" });
		}
		const user = await User.create({ name, email, password });

		// authenticate
		const { accessToken, refreshToken } = generateTokens(user._id);
		await storeRefreshToken(user._id, refreshToken);

		setCookies(res, accessToken, refreshToken);

		sendWelcomeEmail(user);

		res.status(201).json({
			_id: user._id,
			name: user.name,
			email: user.email,
			role: user.role,
		});
	} catch (error) {
		console.log("Error in signup controller", error.message);
		res.status(500).json({ message: error.message });
	}
};

export const login = async (req, res) => {
	try {
		const { email, password } = req.body;
		const user = await User.findOne({ email });

		if (user && (await user.comparePassword(password))) {
			const { accessToken, refreshToken } = generateTokens(user._id);
			await storeRefreshToken(user._id, refreshToken);
			setCookies(res, accessToken, refreshToken);

			res.json({
				_id: user._id,
				name: user.name,
				email: user.email,
				role: user.role,
				sellerStatus: user.sellerStatus,
				suspendedReason: user.suspendedReason,
			});
		} else {
			res.status(400).json({ message: "Invalid email or password" });
		}
	} catch (error) {
		console.log("Error in login controller", error.message);
		res.status(500).json({ message: error.message });
	}
};

export const logout = async (req, res) => {
	try {
		const refreshToken = req.cookies.refreshToken;
		if (refreshToken) {
			const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);
			await redis.del(`refresh_token:${decoded.userId}`);
		}

		res.clearCookie("accessToken");
		res.clearCookie("refreshToken");
		res.json({ message: "Logged out successfully" });
	} catch (error) {
		console.log("Error in logout controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// this will refresh the access token
export const refreshToken = async (req, res) => {
	try {
		const refreshToken = req.cookies.refreshToken;

		if (!refreshToken) {
			return res.status(401).json({ message: "No refresh token provided" });
		}

		const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET);
		const storedToken = await redis.get(`refresh_token:${decoded.userId}`);

		if (storedToken !== refreshToken) {
			return res.status(401).json({ message: "Invalid refresh token" });
		}

		const accessToken = jwt.sign({ userId: decoded.userId }, process.env.ACCESS_TOKEN_SECRET, { expiresIn: "15m" });

		res.cookie("accessToken", accessToken, {
			httpOnly: true,
			secure: process.env.NODE_ENV === "production",
			sameSite: "strict",
			maxAge: 15 * 60 * 1000,
		});

		res.json({ message: "Token refreshed successfully" });
	} catch (error) {
		console.log("Error in refreshToken controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export const getProfile = async (req, res) => {
	try {
		res.json(req.user);
	} catch (error) {
		res.status(500).json({ message: "Server error", error: error.message });
	}
};
// DELETE /api/auth/account  (customer or vendor deletes their own account; admins can't)
export const deleteAccount = async (req, res) => {
	try {
		if (req.user.role === "admin") {
			return res.status(403).json({ message: "Admin accounts can't be deleted from here" });
		}

		if (req.user.role === "vendor") {
			const products = await Product.find({ vendor: req.user._id }).select("image").lean();
			for (const p of products) {
				if (p.image?.includes("res.cloudinary.com")) {
					const publicId = p.image.split("/").pop().split(".")[0];
					try {
						await cloudinary.uploader.destroy(`products/${publicId}`);
					} catch (error) {
						console.log("error deleting vendor product image", error.message);
					}
				}
			}
			await Product.deleteMany({ vendor: req.user._id });
			await redis.del("featured_products"); // rebuilt on next visit without their products
			scheduleMatching();
		}

		await User.findByIdAndDelete(req.user._id);
		sendAccountDeletedEmail(req.user); // still has name/email/role from the request
		await redis.del(`refresh_token:${req.user._id}`);

		res.clearCookie("accessToken");
		res.clearCookie("refreshToken");
		res.json({ message: "Account deleted" });
	} catch (error) {
		console.log("Error in deleteAccount controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export const vendorSignup = async (req, res) => {
	const { email, password, name } = req.body;
	try {
		const pwError = passwordError(password);
		if (pwError) return res.status(400).json({ message: pwError });
		const userExists = await User.findOne({ email });
		if (userExists) {
			return res.status(400).json({ message: "User already exists" });
		}
		const user = await User.create({ name, email, password, role: "vendor" });

		const { accessToken, refreshToken } = generateTokens(user._id);
		await storeRefreshToken(user._id, refreshToken);
		setCookies(res, accessToken, refreshToken);

		sendWelcomeEmail(user);

		res.status(201).json({
			_id: user._id,
			name: user.name,
			email: user.email,
			role: user.role,
		});
	} catch (error) {
		console.log("Error in vendorSignup controller", error.message);
		res.status(500).json({ message: error.message });
	}
};

// PUT /api/auth/profile  body: { name?, phone?, address? }
export const updateProfile = async (req, res) => {
	try {
		const { name, phone, address } = req.body;
		const user = req.user;

		if (name !== undefined) {
			if (!String(name).trim()) {
				return res.status(400).json({ message: "Name cannot be empty" });
			}
			user.name = String(name).trim();
		}
		if (phone !== undefined) user.phone = String(phone).trim();
		if (address !== undefined) {
			const { line1, line2, city, state, postalCode, country } = address || {};
			user.address = { line1, line2, city, state, postalCode, country };
		}

		await user.save();
		res.json(user);
	} catch (error) {
		console.log("Error in updateProfile controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

// PUT /api/auth/change-password  body: { currentPassword, newPassword }
export const changePassword = async (req, res) => {
	try {
		const { currentPassword, newPassword } = req.body;
		if (!currentPassword || !newPassword) {
			return res.status(400).json({ message: "currentPassword and newPassword are required" });
		}
		const pwError = passwordError(newPassword);
		if (pwError) return res.status(400).json({ message: pwError });

		const user = await User.findById(req.user._id);
		if (!(await user.comparePassword(currentPassword))) {
			return res.status(400).json({ message: "Current password is incorrect" });
		}

		user.password = newPassword; // hashed by the pre-save hook
		await user.save();
		sendPasswordChangedEmail(user);

		res.json({ message: "Password updated" });
	} catch (error) {
		console.log("Error in changePassword controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// POST /api/auth/forgot-password  body: { email } - emails a one-time reset link (valid 15 min)
export const forgotPassword = async (req, res) => {
	// same reply whether or not the account exists, so nobody can probe which emails are registered
	const GENERIC = { message: "If an account exists for that email, a reset link has been sent." };
	try {
		const email = String(req.body.email || "").trim();
		if (!email) return res.status(400).json({ message: "Email is required" });

		const user = await User.findOne({ email });
		if (!user) return res.json(GENERIC);

		const token = crypto.randomBytes(32).toString("hex");
		user.resetPasswordToken = hashToken(token); // only the hash is stored
		user.resetPasswordExpires = new Date(Date.now() + 15 * 60 * 1000);
		await user.save({ validateBeforeSave: false });

		const link = `${process.env.CLIENT_URL || "http://localhost:5173"}/reset-password/${token}`;
		await sendMail({
			from: "noreply",
			to: user.email,
			subject: "Reset your Wardrobe password",
			text: `Hi ${user.name},\n\nUse this link to set a new password (valid for 15 minutes):\n${link}\n\nIf you didn't ask for this, you can ignore this email.`,
			html: `<p>Hi ${user.name},</p><p>Click below to set a new password. The link is valid for 15 minutes.</p><p><a href="${link}">Reset my password</a></p><p>If you didn't ask for this, you can ignore this email.</p>`,
		});

		res.json(GENERIC);
	} catch (error) {
		console.log("Error in forgotPassword controller", error.message);
		res.status(500).json({ message: "Could not send the reset email. Please try again." });
	}
};

// POST /api/auth/reset-password/:token  body: { password }
export const resetPassword = async (req, res) => {
	try {
		const { password } = req.body;
		const pwError = passwordError(password);
		if (pwError) return res.status(400).json({ message: pwError });

		const user = await User.findOne({
			resetPasswordToken: hashToken(req.params.token),
			resetPasswordExpires: { $gt: new Date() },
		});
		if (!user) {
			return res.status(400).json({ message: "This reset link is invalid or has expired. Please request a new one." });
		}

		user.password = password; // hashed by the pre-save hook
		user.resetPasswordToken = undefined; // one-time use
		user.resetPasswordExpires = undefined;
		await user.save();
		sendPasswordChangedEmail(user);

		await redis.del(`refresh_token:${user._id}`); // log out any other sessions
		res.json({ message: "Password updated. You can now log in." });
	} catch (error) {
		console.log("Error in resetPassword controller", error.message);
		res.status(500).json({ message: "Server error", error: error.message });
	}
};

export const googleStart = async (req, res) => {
    const { randomBytes, createHash } =
        await import("node:crypto");

    if (
        !process.env.GOOGLE_CLIENT_ID ||
        !process.env.GOOGLE_CLIENT_SECRET ||
        !process.env.GOOGLE_REDIRECT_URI
    ) {
        return res.status(503).send(
            "Google login is not configured"
        );
    }

    const state = randomBytes(32).toString("hex");
    const verifier = randomBytes(32).toString("base64url");

    res.cookie(
        "googleFlow",
        JSON.stringify({ state, verifier }),
        {
            httpOnly: true,
            sameSite: "lax",
            secure: process.env.NODE_ENV === "production",
            maxAge: 600000,
        }
    );

    const params = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        redirect_uri: process.env.GOOGLE_REDIRECT_URI,
        response_type: "code",
        scope: "openid email profile",
        state,
        code_challenge: createHash("sha256")
            .update(verifier)
            .digest("base64url"),
        code_challenge_method: "S256",
        prompt: "select_account",
    });

    res.redirect(
        "https://accounts.google.com/o/oauth2/v2/auth?" +
        params.toString()
    );
};


export const googleCallback = async (req, res) => {
    const frontend =
        process.env.FRONTEND_URL || "http://localhost:5173";

    try {
        const flow = JSON.parse(
            req.cookies.googleFlow || "{}"
        );

        res.clearCookie("googleFlow");

        if (
            !flow.state ||
            flow.state !== req.query.state ||
            typeof req.query.code !== "string"
        ) {
            throw new Error("Invalid OAuth state");
        }

        const tokenResponse = await fetch(
            "https://oauth2.googleapis.com/token",
            {
                method: "POST",
                body: new URLSearchParams({
                    code: req.query.code,
                    client_id: process.env.GOOGLE_CLIENT_ID,
                    client_secret:
                        process.env.GOOGLE_CLIENT_SECRET,
                    redirect_uri:
                        process.env.GOOGLE_REDIRECT_URI,
                    grant_type: "authorization_code",
                    code_verifier: flow.verifier,
                }),
                signal: AbortSignal.timeout(10000),
            }
        );

        if (!tokenResponse.ok) {
            throw new Error("Token exchange failed");
        }

        const { access_token } = await tokenResponse.json();

        const profileResponse = await fetch(
            "https://openidconnect.googleapis.com/v1/userinfo",
            {
                headers: {
                    Authorization: `Bearer ${access_token}`,
                },
                signal: AbortSignal.timeout(10000),
            }
        );

        if (!profileResponse.ok) {
            throw new Error("Google profile failed");
        }

        const googleUser = await profileResponse.json();

        if (
            !googleUser.email_verified ||
            !googleUser.sub ||
            !googleUser.email
        ) {
            throw new Error("Unverified Google account");
        }

        let user = await User.findOne({
            googleId: googleUser.sub,
        });

        if (!user) {
            const existingUser = await User.findOne({
                email: googleUser.email.toLowerCase(),
            });

            if (existingUser) {
                return res.redirect(
                    frontend + "/login?google=existing"
                );
            }

            const { randomBytes } =
                await import("node:crypto");

            user = await User.create({
                googleId: googleUser.sub,
                name: googleUser.name || googleUser.email,
                email: googleUser.email.toLowerCase(),
                password: randomBytes(32).toString("hex"),
                role: "customer",
            });
			sendWelcomeEmail(user);
        }

        // Reuse existing authentication functions
        const { accessToken, refreshToken } =
            generateTokens(user._id);

        await storeRefreshToken(user._id, refreshToken);

        setCookies(res, accessToken, refreshToken);

        res.redirect(frontend + "/");
    } catch (error) {
        console.log("Google authentication failed:", error.message);

        res.redirect(frontend + "/login?google=failed");
    }
};
