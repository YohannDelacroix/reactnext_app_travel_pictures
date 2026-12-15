/**
 * @file create-payment-intent.ts
 * @author Yohann Delacroix
 * @date 2025-04-08
 * 
 * @description
 * This file creates a payment intent with Stripe. It handles incoming requests to create
 * a payment intent, processes the amount and currency, and returns the client secret for the payment.
 * 
 * The function uses the Stripe API to create a payment intent and send back the client secret for frontend use.
 */

import { NextRequest, NextResponse } from "next/server";
import { createStripePaymentIntent } from "@/app/controllers/stripe";

export const runtime = "nodejs";

/**
 * Creates a Stripe PaymentIntent for a selection of photos.
 *
 * The payment amount is calculated exclusively on the server
 * using the gallery information stored in Firestore.
 */
export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { galleryId, photoIds } = body;

        // Validate the gallery identifier
        if (
            typeof galleryId !== "string" ||
            galleryId.trim().length === 0 ||
            galleryId.includes("/")
        ) {
            return NextResponse.json(
                { error: "Invalid gallery ID" },
                { status: 400 }
            );
        }

        // Validate the selected photo identifiers
        if (
            !Array.isArray(photoIds) ||
            photoIds.length === 0 ||
            !photoIds.every(
                id =>
                    typeof id === "string" &&
                    id.trim().length > 0
            )
        ) {
            return NextResponse.json(
                { error: "Invalid photo selection" },
                { status: 400 }
            );
        }

        // Create the Stripe PaymentIntent
        const paymentIntent = await createStripePaymentIntent(
            galleryId,
            photoIds
        );

        return NextResponse.json(
            paymentIntent,
            { status: 201 }
        );

    } catch (error) {
        console.error("Stripe payment creation failed");

        return NextResponse.json(
            { error: "Unable to create Stripe payment" },
            { status: 500 }
        );
    }
}