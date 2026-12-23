# Wardrobe – Multi-Vendor E-Commerce Platform

A multi-vendor marketplace where many sellers list products and customers buy from all of them in one place.
Built by Shreeraksha A Chandavar, Rhea Suvarna and Himavarshini Venkatesh.

## What makes it different
**Automatic vendor price comparator.** When several vendors sell the same item, Wardrobe matches the listings
automatically using text and image similarity. An LLM (Gemini) resolves uncertain matches, and in-stock listings
are ranked by lowest price, so customers always see the best available offer. Out-of-stock listings are never
ranked first.

## What we added
- **Vendor role** alongside admin and customer, with role-based access control
- **Ownership-based authorization**: vendors can only edit their own products; admins can manage all listings
- **Multi-currency orders**: prices stored in INR; each order saves the currency and amount actually paid
- **Transactional emails**: order updates (placed, cancelled, refunded) from a store address, and password
  resets from a separate no-reply address
- **Vendor price comparator** (described above)

## Built on
- JWT authentication with access and refresh tokens
- Stripe checkout
- Redis (Upstash) caching
- Cloudinary image storage
- Admin dashboard and sales analytics

## Tech stack
React (Vite, Zustand, Tailwind) · Node.js · Express · MongoDB Atlas · Redis · Stripe · Cloudinary · Gemini API

## Running locally
1. Copy `.env.example` to `.env` and fill in your own keys
2. `npm run build`
3. `npm run start`

## Credits
Based on the [MERN E-Commerce Store tutorial](https://youtu.be/sX57TLIPNx8). The multi-vendor features, multi-currency orders, emails, chatbots, trend and discount engines, analytics, admin dashboard, vendor portal, cart price change alerts and price comparator were built by us.
