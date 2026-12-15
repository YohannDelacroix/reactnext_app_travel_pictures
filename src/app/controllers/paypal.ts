import "server-only";

import { db } from "@/../libs/firebaseAdmin";
import { generateAccessToken } from "@/../libs/paypal";
import { logPayment } from "@/../libs/paymentLogger";
import { privateGallery } from "../models/privateGallery";
import { calculateTotalPrice } from "@/../libs/pricing";

/**
 * Creates a PayPal order for the selected photos.
 */
export async function createPayPalOrder(
    galleryId: string,
    photoIds: string[]
) {
    const orderRef = db.collection("orders").doc();

    const uniquePhotoIds = [...new Set(photoIds)];

    let amount: number | undefined;
    let paypalOrderId: string | undefined;
    let errorCode = "GALLERY_RETRIEVAL_FAILED";
    let providerDebugId: string | undefined;

    try {
        // Retrieve the private gallery from Firestore
        const gallerySnapshot = await db
            .collection("privateGallery")
            .doc(galleryId)
            .get();

        if (!gallerySnapshot.exists) {
            errorCode = "GALLERY_NOT_FOUND";
            throw new Error("Gallery not found");
        }

        const gallery = gallerySnapshot.data() as privateGallery;

        // Validate the selected photos
        if (uniquePhotoIds.length === 0) {
            errorCode = "NO_PHOTOS_SELECTED";
            throw new Error("No photos selected");
        }

        const validPhotos = uniquePhotoIds.every(id =>
            gallery.photos.some(photo => photo.id === id)
        );

        if (!validPhotos) {
            errorCode = "INVALID_PHOTO_SELECTION";
            throw new Error("Invalid photo selection");
        }

        // Calculate the price on the server
        amount = calculateTotalPrice(
            gallery.photos.length,
            uniquePhotoIds.length,
            gallery.unitPrice
        );

        if (!Number.isSafeInteger(amount) || amount <= 0) {
            errorCode = "INVALID_ORDER_AMOUNT";
            throw new Error("Invalid order amount");
        }

        // Generate the PayPal access token
        errorCode = "ACCESS_TOKEN_FAILED";

        const accessToken = await generateAccessToken();

        // Create the PayPal order
        errorCode = "PAYPAL_ORDER_CREATION_FAILED";

        const response = await fetch(
            `${process.env.PAYPAL_BASE_URL}/v2/checkout/orders`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                    "PayPal-Request-Id": orderRef.id,
                },
                body: JSON.stringify({
                    intent: "CAPTURE",
                    purchase_units: [
                        {
                            custom_id: orderRef.id,
                            description: "Travel Memories photos",
                            amount: {
                                currency_code: "EUR",
                                value: (amount / 100).toFixed(2),
                            },
                        },
                    ],
                }),
                cache: "no-store",
            }
        );

        const data = await response.json();

        if (typeof data.debug_id === "string") {
            providerDebugId = data.debug_id;
        }

        if (!response.ok || typeof data.id !== "string") {
            throw new Error("Failed to create PayPal order");
        }

        paypalOrderId = data.id;

        // Save the pending order in Firestore
        errorCode = "ORDER_PERSISTENCE_FAILED";

        await orderRef.set({
            galleryId,
            photoIds: uniquePhotoIds,
            amount,
            currency: "EUR",
            paymentProvider: "paypal",
            paypalOrderId,
            status: "pending",
            createdAt: new Date(),
        });

        // Log the successful order creation
        await logPayment({
            level: "INFO",
            event: "ORDER_CREATED",
            paymentProvider: "paypal",
            orderId: orderRef.id,
            providerOrderId: paypalOrderId,
            galleryId,
            amount,
            currency: "EUR",
            photoCount: uniquePhotoIds.length,
            status: "pending",
            message: "PayPal order successfully created",
        });

        return {
            id: paypalOrderId,
        };

    } catch (error) {
        // Log the order creation failure
        await logPayment({
            level: "ERROR",
            event: "ORDER_CREATION_FAILED",
            paymentProvider: "paypal",
            orderId: orderRef.id,
            providerOrderId: paypalOrderId,
            galleryId,
            amount,
            currency: "EUR",
            photoCount: uniquePhotoIds.length,
            errorCode,
            providerDebugId,
            message: "Failed to create PayPal order",
        });

        throw error;
    }
}

/**
 * Captures an approved PayPal order and updates
 * the corresponding Firestore document.
 *
 * @param paypalOrderId - The PayPal order identifier.
 */
export async function capturePayPalOrder(
    paypalOrderId: string
) {
    let orderId: string | undefined;
    let galleryId: string | undefined;
    let captureId: string | undefined;
    let amount: number | undefined;
    let currency: string | undefined;
    let photoCount: number | undefined;
    let providerDebugId: string | undefined;
    let errorCode = "ORDER_RETRIEVAL_FAILED";

    try {
        // Retrieve the corresponding Firestore order
        const orderSnapshot = await db
            .collection("orders")
            .where("paypalOrderId", "==", paypalOrderId)
            .limit(1)
            .get();

        if (orderSnapshot.empty) {
            errorCode = "ORDER_NOT_FOUND";
            throw new Error("Order not found");
        }

        const orderDoc = orderSnapshot.docs[0];
        const order = orderDoc.data();

        // Retrieve the order information for logging
        orderId = orderDoc.id;
        galleryId = order.galleryId;
        amount = order.amount;
        currency = order.currency;
        photoCount = Array.isArray(order.photoIds)
            ? order.photoIds.length
            : undefined;

        // Verify the payment provider
        if (order.paymentProvider !== "paypal") {
            errorCode = "INVALID_PAYMENT_PROVIDER";
            throw new Error("Invalid payment provider");
        }

        // Prevent duplicate payment processing
        if (order.status === "paid") {
            await logPayment({
                level: "INFO",
                event: "PAYMENT_ALREADY_COMPLETED",
                paymentProvider: "paypal",
                orderId,
                providerOrderId: paypalOrderId,
                galleryId,
                captureId: order.paypalCaptureId,
                amount,
                currency,
                photoCount,
                status: "paid",
                message: "PayPal order was already paid",
            });

            return {
                id: paypalOrderId,
                status: "COMPLETED",
            };
        }

        if (order.status !== "pending") {
            errorCode = "INVALID_ORDER_STATUS";
            throw new Error("Invalid order status");
        }

        // Log the capture attempt
        await logPayment({
            level: "INFO",
            event: "CAPTURE_STARTED",
            paymentProvider: "paypal",
            orderId,
            providerOrderId: paypalOrderId,
            galleryId,
            amount,
            currency,
            photoCount,
            status: "pending",
            message: "PayPal capture started",
        });

        // Generate the PayPal access token
        errorCode = "ACCESS_TOKEN_FAILED";

        const accessToken = await generateAccessToken();

        // Capture the PayPal order
        errorCode = "PAYPAL_CAPTURE_FAILED";

        const response = await fetch(
            `${process.env.PAYPAL_BASE_URL}/v2/checkout/orders/${encodeURIComponent(paypalOrderId)}/capture`,
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                    "PayPal-Request-Id": `capture-${orderDoc.id}`,
                },
                body: JSON.stringify({}),
                cache: "no-store",
            }
        );

        const data = await response.json();

        if (typeof data.debug_id === "string") {
            providerDebugId = data.debug_id;
        }

        if (!response.ok) {
            throw new Error("Failed to capture PayPal order");
        }

        // Retrieve the captured payment
        const purchaseUnit = data.purchase_units?.[0];
        const captures = purchaseUnit?.payments?.captures;
        const capture = captures?.[0];

        if (typeof capture?.id === "string") {
            captureId = capture.id;
        }

        // Verify the payment status
        errorCode = "PAYMENT_NOT_COMPLETED";

        if (
            data.id !== paypalOrderId ||
            data.status !== "COMPLETED" ||
            data.purchase_units?.length !== 1 ||
            captures?.length !== 1 ||
            capture?.status !== "COMPLETED" ||
            !capture.id
        ) {
            throw new Error("Payment not completed");
        }

        // Verify the captured amount and currency
        errorCode = "PAYMENT_AMOUNT_MISMATCH";

        const expectedAmount = (order.amount / 100).toFixed(2);

        if (
            capture.amount?.value !== expectedAmount ||
            capture.amount?.currency_code !== order.currency
        ) {
            throw new Error("Payment amount or currency mismatch");
        }

        // Update the Firestore order atomically
        errorCode = "ORDER_UPDATE_FAILED";

        const orderUpdated = await db.runTransaction(
            async transaction => {
                const snapshot = await transaction.get(orderDoc.ref);
                const currentOrder = snapshot.data();

                if (currentOrder?.status === "paid") {
                    return false;
                }

                if (currentOrder?.status !== "pending") {
                    throw new Error("Invalid order status");
                }

                transaction.update(orderDoc.ref, {
                    status: "paid",
                    paypalCaptureId: capture.id,
                    paidAt: new Date(),
                });

                return true;
            }
        );

        // Log the successful payment
        await logPayment({
            level: "INFO",
            event: orderUpdated
                ? "PAYMENT_COMPLETED"
                : "PAYMENT_ALREADY_COMPLETED",
            paymentProvider: "paypal",
            orderId,
            providerOrderId: paypalOrderId,
            galleryId,
            captureId,
            amount,
            currency,
            photoCount,
            status: "paid",
            message: orderUpdated
                ? "PayPal payment successfully completed"
                : "PayPal order was already paid",
        });

        return {
            id: paypalOrderId,
            captureId: capture.id,
            status: "COMPLETED",
        };

    } catch (error) {
        // Log the capture failure
        await logPayment({
            level: "ERROR",
            event: "CAPTURE_FAILED",
            paymentProvider: "paypal",
            orderId,
            providerOrderId: paypalOrderId,
            galleryId,
            captureId,
            amount,
            currency,
            photoCount,
            errorCode,
            providerDebugId,
            message: "PayPal capture processing failed",
        });

        throw error;
    }
}