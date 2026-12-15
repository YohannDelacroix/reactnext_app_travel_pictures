
/**
 * @file requireAdmin.ts
 * @description Provides server-side authentication and administrator
 * authorization for protected API routes.
 * @author Yohann Delacroix
 * @date 2026-12-15
 */

import { NextRequest, NextResponse } from "next/server";
import { db, verifyToken } from "./firebaseAdmin";

/**
 * Verifies that the incoming request belongs to an authenticated
 * user with administrator privileges.
 *
 * @param req - The incoming HTTP request containing the Firebase token.
 * @returns An error response if access is denied, or null if authorized.
 */
export async function requireAdmin(
    req: NextRequest
): Promise<NextResponse | null> {

    // Retrieve the Firebase authentication token from cookies.
    const token = req.cookies.get("token")?.value;

    if (!token) {
        return NextResponse.json(
            { error: "Unauthorized" },
            { status: 401 }
        );
    }

    // Verify the Firebase authentication token.
    let uid: string;

    try {
        const decodedToken = await verifyToken(token);
        uid = decodedToken.uid;
    } catch (error) {
        console.error("Authentication error:", error);

        return NextResponse.json(
            { error: "Unauthorized" },
            { status: 401 }
        );
    }

    try {
        // Retrieve the authenticated user's document from Firestore.
        const userDoc = await db
            .collection("users")
            .doc(uid)
            .get();

        // Ensure that the user exists and has administrator privileges.
        if (!userDoc.exists || userDoc.data()?.role !== "admin") {
            return NextResponse.json(
                { error: "Forbidden" },
                { status: 403 }
            );
        }

        // The user is authenticated and authorized.
        return null;

    } catch (error) {
        console.error("Authorization error:", error);

        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
