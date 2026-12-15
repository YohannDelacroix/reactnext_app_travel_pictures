import "server-only";

import { db } from "./firebaseAdmin";
import { FieldValue } from "firebase-admin/firestore";

type LogLevel = "INFO" | "WARNING" | "ERROR";

type PaymentProvider = "paypal" | "stripe";

type PaymentEvent =
    | "ORDER_CREATED"
    | "ORDER_CREATION_FAILED"
    | "CAPTURE_STARTED"
    | "CAPTURE_FAILED"
    | "PAYMENT_VERIFICATION_STARTED"
    | "PAYMENT_VERIFICATION_FAILED"
    | "PAYMENT_COMPLETED"
    | "PAYMENT_ALREADY_COMPLETED"
    | "PAYMENT_CANCELLED"
    | "PAYMENT_PENDING"
    | "PAYMENT_REFUNDED"
    | "WEBHOOK_RECEIVED"
    | "WEBHOOK_VERIFICATION_FAILED";

interface PaymentLog {
    level: LogLevel;
    event: PaymentEvent;
    paymentProvider: PaymentProvider;
    orderId?: string;
    providerOrderId?: string;
    galleryId?: string;
    captureId?: string;
    amount?: number;
    currency?: string;
    photoCount?: number;
    status?: string;
    message?: string;
    errorCode?: string;
    providerDebugId?: string;
}

/**
 * Writes a structured payment log to the server
 * console and persists it in Firestore.
 */
export async function logPayment(
    log: PaymentLog
): Promise<void> {
    const timestamp = new Date().toISOString();

    // Remove undefined fields before saving to Firestore
    const cleanLog = Object.fromEntries(
        Object.entries(log).filter(
            ([, value]) => value !== undefined
        )
    );

    const logEntry = {
        timestamp,
        ...cleanLog,
    };

    // Write the log to the server console
    const consoleMessage = JSON.stringify(logEntry);

    switch (log.level) {
        case "ERROR":
            console.error(consoleMessage);
            break;

        case "WARNING":
            console.warn(consoleMessage);
            break;

        default:
            console.info(consoleMessage);
            break;
    }

    // Persist the log in Firestore
    try {
        await db.collection("paymentLogs").add({
            ...cleanLog,
            timestamp: FieldValue.serverTimestamp(),
        });
    } catch {
        // A logging failure must not invalidate a payment
        console.error(
            JSON.stringify({
                timestamp: new Date().toISOString(),
                level: "ERROR",
                event: "PAYMENT_LOG_PERSISTENCE_FAILED",
                originalEvent: log.event,
                paymentProvider: log.paymentProvider,
                orderId: log.orderId,
                providerOrderId: log.providerOrderId,
                galleryId: log.galleryId,
            })
        );
    }
}