import { NextRequest, NextResponse } from "next/server";

/**
 * Validates authentication tokens for protected pages and API routes.
 *
 * API requests receive a 401 response when authentication fails.
 * Page requests are redirected to the login page.
 *
 * Administrator permissions are checked directly by protected API routes.
 */
export async function middleware(req: NextRequest) {
    const token = req.cookies.get("token")?.value;
    const isApiRequest = req.nextUrl.pathname.startsWith("/api/");

    // Handle missing authentication tokens.
    if (!token) {
        if (isApiRequest) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        return NextResponse.redirect(
            new URL("/travelmemories/login/", req.url)
        );
    }

    try {
        // Verify the authentication token.
        const response = await fetch(
            new URL("/api/auth/verifyToken", req.url),
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ token }),
            }
        );

        if (!response.ok) {
            throw new Error("Invalid token");
        }

        return NextResponse.next();

    } catch (error) {
        console.error(
            "Authentication error:",
            (error as Error).message
        );

        // Return an HTTP error instead of redirecting API requests.
        if (isApiRequest) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        return NextResponse.redirect(
            new URL("/travelmemories/login/", req.url)
        );
    }
}

// Define protected pages and API routes.
export const config = {
    matcher: [
        "/travelmemories/uploadShooting/:path*",
        "/travelmemories/admin/:path*",
        "/api/privateGallery",
        "/api/uploadPhotos"
    ]
};