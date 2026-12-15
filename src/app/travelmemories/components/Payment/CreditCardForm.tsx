"use client";

import React, { useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import {
    useStripe,
    useElements,
    CardElement,
} from "@stripe/react-stripe-js";

import { useDispatch, useSelector } from "react-redux";
import { useRouter } from "next/navigation";

import { RootState } from "../../store/store";
import { setPaymentStatus } from "../../store/userSlice";
import { paymentStatusType } from "../../types/paymentStatusType";
import { PATH_PAYMENT_CONFIRMATION } from "@/constants/paths";

/**
 * Renders the Stripe credit card payment form.
 *
 * The payment amount is calculated on the server
 * and the payment is verified before confirmation.
 */
const CreditCardForm = () => {
    const stripe = useStripe();
    const elements = useElements();

    const dispatch = useDispatch();
    const router = useRouter();
    const { t } = useTranslation();

    const [loading, setLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");
    const [cardComplete, setCardComplete] = useState(false);
    const [verificationPending, setVerificationPending] =
        useState(false);

    const processingRef = useRef(false);

    // Retrieve the gallery and selected photos from Redux
    const galleryId = useSelector(
        (state: RootState) => state.gallery.galleryId
    );

    const selectedPhotos = useSelector(
        (state: RootState) => state.cart.selectedPhotos
    );

    const isStaticMode =
        process.env.NEXT_PUBLIC_STATIC_MODE === "true";

    const disabled =
        !stripe ||
        !elements ||
        !cardComplete ||
        !galleryId ||
        selectedPhotos.length === 0 ||
        loading ||
        verificationPending ||
        isStaticMode;

    /**
     * Creates and confirms a Stripe payment.
     */
    const handleSubmit = async (
        event: React.FormEvent<HTMLFormElement>
    ) => {
        event.preventDefault();

        if (
            !stripe ||
            !elements ||
            disabled ||
            processingRef.current
        ) {
            return;
        }

        const cardElement = elements.getElement(CardElement);

        if (!cardElement) {
            return;
        }

        processingRef.current = true;

        setLoading(true);
        setErrorMessage("");

        let paymentConfirmationStarted = false;

        try {
            // Retrieve the selected photo identifiers
            const photoIds = selectedPhotos.map(
                photo => photo.id
            );

            // Create the PaymentIntent on the server
            const createResponse = await fetch(
                "/api/checkout/stripe",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        galleryId,
                        photoIds,
                    }),
                }
            );

            const createData = await createResponse.json();

            if (
                !createResponse.ok ||
                typeof createData.id !== "string" ||
                typeof createData.clientSecret !== "string"
            ) {
                throw new Error(
                    "Unable to create Stripe payment"
                );
            }

            // Confirm the payment using Stripe Elements
            paymentConfirmationStarted = true;

            const result = await stripe.confirmCardPayment(
                createData.clientSecret,
                {
                    payment_method: {
                        card: cardElement,
                    },
                }
            );

            // Handle an explicitly declined payment
            if (result.error) {
                if (result.error.type === "card_error") {
                    dispatch(
                        setPaymentStatus(
                            paymentStatusType.FAILED
                        )
                    );

                    router.push(PATH_PAYMENT_CONFIRMATION);

                    return;
                }

                throw new Error(
                    "Stripe payment confirmation uncertain"
                );
            }

            // Verify the Stripe client response
            if (
                !result.paymentIntent ||
                result.paymentIntent.id !== createData.id ||
                result.paymentIntent.status !== "succeeded"
            ) {
                throw new Error(
                    "Stripe payment not confirmed"
                );
            }

            // Verify the payment directly on our backend
            const confirmResponse = await fetch(
                "/api/checkout/stripe/confirm-payment",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        paymentIntentId:
                            result.paymentIntent.id,
                    }),
                }
            );

            const confirmData = await confirmResponse.json();

            if (
                !confirmResponse.ok ||
                confirmData.id !== createData.id ||
                confirmData.status !== "COMPLETED"
            ) {
                throw new Error(
                    "Unable to verify Stripe payment"
                );
            }

            // Update Redux only after server verification
            dispatch(
                setPaymentStatus(
                    paymentStatusType.COMPLETED
                )
            );

            router.push(PATH_PAYMENT_CONFIRMATION);

        } catch {
            if (paymentConfirmationStarted) {
                // Prevent another payment when the
                // previous payment status is uncertain
                setVerificationPending(true);

                setErrorMessage(
                    t("payment.verificationPending", {
                        defaultValue:
                            "Your payment could not be verified. " +
                            "Please do not attempt another payment.",
                    })
                );
            } else {
                setErrorMessage(
                    t("payment.creationError", {
                        defaultValue:
                            "Unable to initialize the payment. " +
                            "Please try again.",
                    })
                );
            }

        } finally {
            processingRef.current = false;
            setLoading(false);
        }
    };

    return (
        <form
            onSubmit={handleSubmit}
            className="flex flex-col gap-y-4"
        >
            {/* Stripe credit card inputs */}
            <div className="border border-gray-300 p-3 rounded-lg bg-white">
                <CardElement
                    onChange={event => {
                        setCardComplete(event.complete);
                    }}
                    options={{
                        style: {
                            base: {
                                fontSize: "16px",
                                color: "#1F2937",
                            },
                        },
                    }}
                />
            </div>

            {/* Payment error message */}
            {errorMessage && (
                <p
                    role="alert"
                    className="text-center text-red-600 text-sm"
                >
                    {errorMessage}
                </p>
            )}

            {/* Static mode information */}
            {isStaticMode && (
                <p className="text-center text-gray-500 text-sm">
                    <Trans
                        i18nKey="payment.staticModeUnavailable"
                        defaults="Payment is unavailable in static mode."
                    />
                </p>
            )}

            {/* Payment validation */}
            <div className="flex flex-col gap-y-3 mt-4">
                <button
                    type="submit"
                    disabled={disabled}
                    aria-busy={loading}
                    className="flex justify-center items-center gap-x-2 relative text-black text-center hover:brightness-95 transition-all w-full bg-mygreen py-3 font-bold text-[1.4rem] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {loading && (
                        <span
                            aria-hidden="true"
                            className="inline-block h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-black/30 border-t-black"
                        />
                    )}

                    <span className="uppercase">
                        {loading ? (
                            <Trans
                                i18nKey="payment.processingPayment"
                                defaults="Processing payment..."
                            />
                        ) : (
                            <Trans
                                i18nKey="payment.confirmCardButton"
                                defaults="Confirm and pay"
                            />
                        )}
                    </span>
                </button>

                <p className="text-center">
                    <Trans
                        i18nKey="sidebar.securePayment"
                        defaults="🔒 Secure payment with SSL encryption."
                    />
                </p>
            </div>
        </form>
    );
};

export default CreditCardForm;