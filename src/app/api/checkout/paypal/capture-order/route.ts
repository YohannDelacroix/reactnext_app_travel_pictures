import { NextResponse } from "next/server";
import { capturePayPalOrder } from "@/app/controllers/paypal";

export const runtime = "nodejs";

/**
 * Captures an approved PayPal order.
 */
export async function POST(req: Request) {
    try {
        // Restrict this initial implementation to Sandbox
        if (
            process.env.PAYPAL_BASE_URL !==
            "https://api-m.sandbox.paypal.com"
        ) {
            return NextResponse.json(
                { error: "Sandbox environment required" },
                { status: 403 }
            );
        }

        const { orderId } = await req.json();

        // Validate the PayPal order identifier
        if (
            typeof orderId !== "string" ||
            !/^[a-zA-Z0-9]+$/.test(orderId)
        ) {
            return NextResponse.json(
                { error: "Invalid PayPal order ID" },
                { status: 400 }
            );
        }

        // Capture the PayPal order
        const result = await capturePayPalOrder(orderId);

        return NextResponse.json(result, {
            status: 200,
        });

    } catch (error) {
        console.error("PayPal capture-order error:", error);

        return NextResponse.json(
            { error: "Failed to capture PayPal order" },
            { status: 500 }
        );
    }
}