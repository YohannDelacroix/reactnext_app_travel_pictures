import { NextResponse } from "next/server";
import { createPayPalOrder } from "@/app/controllers/paypal";

export const runtime = "nodejs";

/**
 * Creates a PayPal order.
 */
export async function POST(req: Request) {
    try {
        const { galleryId, photoIds } = await req.json();

        // Validate the request body
        if (
            typeof galleryId !== "string" ||
            !galleryId.trim() ||
            galleryId.includes("/") ||
            !Array.isArray(photoIds) ||
            photoIds.length === 0 ||
            !photoIds.every(
                id => typeof id === "string" && id.length > 0
            )
        ) {
            return NextResponse.json(
                { error: "Invalid gallery or photo selection" },
                { status: 400 }
            );
        }

        // Create the PayPal order
        const order = await createPayPalOrder(
            galleryId,
            photoIds
        );

        return NextResponse.json(order, { status: 201 });

    } catch (error) {
        console.error("PayPal create-order error:", error);

        return NextResponse.json(
            { error: "Failed to create PayPal order" },
            { status: 500 }
        );
    }
}