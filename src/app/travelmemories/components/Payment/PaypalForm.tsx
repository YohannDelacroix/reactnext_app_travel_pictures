
"use client";

import React, { useState } from "react";
import {
    PayPalScriptProvider,
    PayPalButtons,
    usePayPalScriptReducer,
} from "@paypal/react-paypal-js";

import { Trans, useTranslation } from "react-i18next";
import { useDispatch, useSelector } from "react-redux";
import { useRouter } from "next/navigation";

import { RootState } from "../../store/store";
import { setPaymentStatus } from "../../store/userSlice";
import { paymentStatusType } from "../../types/paymentStatusType";
import { PATH_PAYMENT_CONFIRMATION } from "@/constants/paths";
import Loading from "../Loading/Loading";

/**
 * Displays a spinner while the PayPal SDK is loading.
 */
const PaypalLoading = () => {
    const [{ isPending, isRejected, isInitial }] =
        usePayPalScriptReducer();

    if (isPending || isInitial) {
        return <Loading />;
    }

    if (isRejected) {
        return (
            <p className="text-red-600 text-center">
                <Trans
                    i18nKey="payment.paypalLoadingError"
                    defaults="Unable to load PayPal. Please refresh the page."
                />
            </p>
        );
    }

    return null;
};

/**
 * Renders the PayPal payment form and handles
 * order creation, approval and capture.
 */
const PaypalForm = () => {
    const { t } = useTranslation();
    const dispatch = useDispatch();
    const router = useRouter();

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [captureUncertain, setCaptureUncertain] = useState(false);

    // Retrieve selected photos from Redux
    const selectedPhotos = useSelector(
        (state: RootState) => state.cart.selectedPhotos
    );

    // Retrieve the current gallery ID from Redux
    const galleryId = useSelector(
        (state: RootState) => state.gallery.galleryId
    );

    const clientId = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID;

    const isStaticMode =
        process.env.NEXT_PUBLIC_STATIC_MODE === "true";

    /**
     * Creates a PayPal order through the backend.
     */
    const createOrder = async (): Promise<string> => {
        setError("");

        if (
            isStaticMode ||
            !galleryId ||
            selectedPhotos.length === 0 ||
            captureUncertain
        ) {
            throw new Error("Invalid checkout state");
        }

        const response = await fetch(
            "/api/checkout/paypal/create-order",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    galleryId,
                    photoIds: selectedPhotos.map((photo) => photo.id),
                }),
            }
        );

        const data = await response.json();

        if (!response.ok || !data.id) {
            throw new Error(
                data.error || "Failed to create PayPal order"
            );
        }

        return data.id;
    };

    /**
     * Captures the order after the customer's approval.
     */
    const captureOrder = async (orderId: string) => {
        setLoading(true);
        setError("");

        try {
            const response = await fetch(
                "/api/checkout/paypal/capture-order",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        orderId,
                    }),
                }
            );

            const data = await response.json();

            if (!response.ok || data.status !== "COMPLETED") {
                throw new Error(
                    data.error || "Payment not confirmed"
                );
            }

            // Update the Redux payment status
            dispatch(
                setPaymentStatus(paymentStatusType.COMPLETED)
            );

            // Redirect to the confirmation page
            router.push(PATH_PAYMENT_CONFIRMATION);
        } catch (error) {
            console.error("PayPal capture error:", error);

            // Prevent an immediate second payment attempt
            setCaptureUncertain(true);

            setError(
                t("payment.paypalCaptureError", {
                    defaultValue:
                        "We could not confirm your payment. Please check your payment status before trying again.",
                })
            );
        } finally {
            setLoading(false);
        }
    };

    // Validate the PayPal configuration
    if (!clientId) {
        return (
            <p className="text-red-600 text-center">
                Missing PayPal Client ID configuration.
            </p>
        );
    }

    return (
        <div className="flex flex-col gap-y-5">
            <p>
                <Trans
                    i18nKey="payment.paypalDescription"
                    defaults="By choosing this payment method, you will be redirected to PayPal's secure server to approve your payment."
                />
            </p>

            <PayPalScriptProvider
                options={{
                    clientId,
                    currency: "EUR",
                    intent: "capture",
                    components: "buttons",
                }}
            >
                <div className="min-h-[70px] w-full flex flex-col items-center">
                    <PaypalLoading />

                    <PayPalButtons
                        className="w-[50%]"
                        style={{
                            layout: "vertical",
                            color: "gold",
                            shape: "rect",
                            label: "paypal",
                            height: 50,
                        }}
                        fundingSource="paypal"
                        disabled={
                            loading ||
                            !galleryId ||
                            selectedPhotos.length === 0 ||
                            isStaticMode ||
                            captureUncertain
                        }
                        createOrder={createOrder}
                        onApprove={async (data) => {
                            await captureOrder(data.orderID);
                        }}
                        onCancel={() => {
                            setError(
                                t("payment.paypalCancelled", {
                                    defaultValue: "Payment cancelled.",
                                })
                            );
                        }}
                        onError={(error) => {
                            console.error("PayPal error:", error);

                            setError(
                                t("payment.paypalError", {
                                    defaultValue:
                                        "An error occurred during the PayPal payment.",
                                })
                            );
                        }}
                    />
                </div>
            </PayPalScriptProvider>

            {isStaticMode && (
                <p className="text-gray-500 text-center">
                    <Trans
                        i18nKey="payment.staticMode"
                        defaults="PayPal payment is unavailable in static mode."
                    />
                </p>
            )}

            {loading && (
                <div className="text-center">
                    <Loading />

                    <Trans
                        i18nKey="payment.processing"
                        defaults="Processing your payment..."
                    />
                </div>
            )}

            {error && (
                <p className="text-red-600 text-center">
                    {error}
                </p>
            )}

            <p className="text-center">
                <Trans
                    i18nKey="sidebar.securePayment"
                    defaults="🔒 Secure payment with SSL encryption."
                />
            </p>
        </div>
    );
};

export default PaypalForm;
