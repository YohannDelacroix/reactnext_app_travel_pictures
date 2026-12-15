import "server-only";

import { db } from "@/../libs/firebaseAdmin";
import { stripe } from "@/../libs/stripe";
import { logPayment } from "@/../libs/paymentLogger";
import { calculateTotalPrice } from "@/../libs/pricing";
import { privateGallery } from "../models/privateGallery";

/**
 * Creates a Stripe PaymentIntent for the selected photos
 * and saves the corresponding order in Firestore.
 */
export async function createStripePaymentIntent(
    galleryId: string,
    photoIds: string[]
) {
    const orderRef = db.collection("orders").doc();
    const uniquePhotoIds = [...new Set(photoIds)];

    let amount: number | undefined;
    let stripePaymentIntentId: string | undefined;
    let errorCode = "GALLERY_RETRIEVAL_FAILED";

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

        // Create the Stripe PaymentIntent
        errorCode = "STRIPE_PAYMENT_INTENT_CREATION_FAILED";

        const paymentIntent = await stripe.paymentIntents.create(
            {
                amount,
                currency: "eur",
                payment_method_types: ["card"],
                description: "Travel Memories photos",
                metadata: {
                    orderId: orderRef.id,
                    galleryId,
                },
            },
            {
                idempotencyKey: orderRef.id,
            }
        );

        stripePaymentIntentId = paymentIntent.id;

        if (!paymentIntent.client_secret) {
            errorCode = "MISSING_CLIENT_SECRET";
            throw new Error("Missing Stripe client secret");
        }

        // Save the pending order in Firestore
        errorCode = "ORDER_PERSISTENCE_FAILED";

        await orderRef.set({
            galleryId,
            photoIds: uniquePhotoIds,
            amount,
            currency: "EUR",
            paymentProvider: "stripe",
            stripePaymentIntentId,
            status: "pending",
            createdAt: new Date(),
        });

        // Log the successful order creation
        await logPayment({
            level: "INFO",
            event: "ORDER_CREATED",
            paymentProvider: "stripe",
            orderId: orderRef.id,
            providerOrderId: stripePaymentIntentId,
            galleryId,
            amount,
            currency: "EUR",
            photoCount: uniquePhotoIds.length,
            status: "pending",
            message: "Stripe PaymentIntent successfully created",
        });

        return {
            id: stripePaymentIntentId,
            clientSecret: paymentIntent.client_secret,
        };

    } catch (error) {
        // Log the order creation failure
        await logPayment({
            level: "ERROR",
            event: "ORDER_CREATION_FAILED",
            paymentProvider: "stripe",
            orderId: orderRef.id,
            providerOrderId: stripePaymentIntentId,
            galleryId,
            amount,
            currency: "EUR",
            photoCount: uniquePhotoIds.length,
            errorCode,
            message: "Failed to create Stripe PaymentIntent",
        });

        throw error;
    }
}

/**
 * Verifies a Stripe payment and updates
 * the corresponding Firestore order.
 *
 * @param paymentIntentId - The Stripe PaymentIntent identifier.
 */
export async function confirmStripePayment(
    paymentIntentId: string
) {
    let orderId: string | undefined;
    let galleryId: string | undefined;
    let amount: number | undefined;
    let currency: string | undefined;
    let photoCount: number | undefined;
    let errorCode = "ORDER_RETRIEVAL_FAILED";

    try {
        // Retrieve the corresponding Firestore order
        const orderSnapshot = await db
            .collection("orders")
            .where("stripePaymentIntentId", "==", paymentIntentId)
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
        if (order.paymentProvider !== "stripe") {
            errorCode = "INVALID_PAYMENT_PROVIDER";
            throw new Error("Invalid payment provider");
        }

        // Prevent duplicate payment processing
        if (order.status === "paid") {
            await logPayment({
                level: "INFO",
                event: "PAYMENT_ALREADY_COMPLETED",
                paymentProvider: "stripe",
                orderId,
                providerOrderId: paymentIntentId,
                galleryId,
                amount,
                currency,
                photoCount,
                status: "paid",
                message: "Stripe order was already paid",
            });

            return {
                id: paymentIntentId,
                status: "COMPLETED",
            };
        }

        if (order.status !== "pending") {
            errorCode = "INVALID_ORDER_STATUS";
            throw new Error("Invalid order status");
        }

        // Log the payment verification attempt
        await logPayment({
            level: "INFO",
            event: "PAYMENT_VERIFICATION_STARTED",
            paymentProvider: "stripe",
            orderId,
            providerOrderId: paymentIntentId,
            galleryId,
            amount,
            currency,
            photoCount,
            status: "pending",
            message: "Stripe payment verification started",
        });

        // Retrieve the PaymentIntent directly from Stripe
        errorCode = "STRIPE_PAYMENT_RETRIEVAL_FAILED";

        const paymentIntent = await stripe.paymentIntents.retrieve(
            paymentIntentId
        );

        // Verify the payment status
        errorCode = "PAYMENT_NOT_COMPLETED";

        if (
            paymentIntent.id !== paymentIntentId ||
            paymentIntent.status !== "succeeded"
        ) {
            throw new Error("Payment not completed");
        }

        // Verify the order metadata
        errorCode = "PAYMENT_METADATA_MISMATCH";

        if (
            paymentIntent.metadata.orderId !== orderDoc.id ||
            paymentIntent.metadata.galleryId !== order.galleryId
        ) {
            throw new Error("Payment metadata mismatch");
        }

        // Verify the captured amount and currency
        errorCode = "PAYMENT_AMOUNT_MISMATCH";

        if (
            paymentIntent.amount !== order.amount ||
            paymentIntent.amount_received !== order.amount ||
            paymentIntent.currency.toUpperCase() !== order.currency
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
            paymentProvider: "stripe",
            orderId,
            providerOrderId: paymentIntentId,
            galleryId,
            amount,
            currency,
            photoCount,
            status: "paid",
            message: orderUpdated
                ? "Stripe payment successfully completed"
                : "Stripe order was already paid",
        });

        return {
            id: paymentIntentId,
            status: "COMPLETED",
        };

    } catch (error) {
        // Log the payment verification failure
        await logPayment({
            level: "ERROR",
            event: "PAYMENT_VERIFICATION_FAILED",
            paymentProvider: "stripe",
            orderId,
            providerOrderId: paymentIntentId,
            galleryId,
            amount,
            currency,
            photoCount,
            errorCode,
            message: "Stripe payment verification failed",
        });

        throw error;
    }
}