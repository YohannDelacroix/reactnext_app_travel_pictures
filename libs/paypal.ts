import "server-only";

/**
 * Generates an OAuth 2.0 access token
 * to authenticate PayPal API requests.
 */
export async function generateAccessToken(): Promise<string> {
    const clientId = process.env.PAYPAL_CLIENT_ID;
    const clientSecret = process.env.PAYPAL_CLIENT_SECRET;
    const baseUrl = process.env.PAYPAL_BASE_URL;

    if (!clientId || !clientSecret || !baseUrl) {
        throw new Error("Missing PayPal configuration");
    }

    const auth = Buffer.from(
        `${clientId}:${clientSecret}`
    ).toString("base64");

    const response = await fetch(
        `${baseUrl}/v1/oauth2/token`,
        {
            method: "POST",
            headers: {
                Authorization: `Basic ${auth}`,
                "Content-Type": "application/x-www-form-urlencoded",
            },
            body: "grant_type=client_credentials",
            cache: "no-store",
        }
    );

    if (!response.ok) {
        throw new Error("Failed to generate PayPal access token");
    }

    const data = await response.json();

    return data.access_token;
}