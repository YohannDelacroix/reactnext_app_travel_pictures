import { NextRequest, NextResponse } from "next/server";
import { confirmStripePayment } from "@/app/controllers/stripe";

export const runtime = "nodejs";

/**
 * Verifies a Stripe payment directly with the Stripe API
 * and updates the corresponding Firestore order.
 */
export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { paymentIntentId } = body;

        // Validate the Stripe PaymentIntent identifier
        if (
            typeof paymentIntentId !== "string" ||
            !/^pi_[a-zA-Z0-9]+$/.test(paymentIntentId)
        ) {
            return NextResponse.json(
                { error: "Invalid Stripe PaymentIntent ID" },
                { status: 400 }
            );
        }

        // Verify the payment on the server
        const payment = await confirmStripePayment(
            paymentIntentId
        );

        return NextResponse.json(
            payment,
            { status: 200 }
        );

    } catch (error) {
        console.error("Stripe payment verification failed");

        return NextResponse.json(
            { error: "Unable to verify Stripe payment" },
            { status: 500 }
        );
    }
}