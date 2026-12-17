import { db } from "@/../libs/firebaseAdmin";
import { requireAdmin } from "@/../libs/requireAdmin";
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

/**
 * Generates a unique shooting ID that does not exist in Firestore.
 * Access is restricted to authenticated administrators.
 */
export async function POST(request: NextRequest) {
    // Restrict shooting ID generation to administrators.
    const authError = await requireAdmin(request);

    if (authError) {
        return authError;
    }

    try {
        let shootingId;
        let exists = true;

        while (exists) {
            shootingId = randomUUID();

            const docRef = db
                .collection("privateGallery")
                .doc(shootingId);

            const docSnapshot = await docRef.get();

            exists = docSnapshot.exists;
        }

        return NextResponse.json({ shootingId });

    } catch (error) {
        console.error("Error generating shooting ID:", error);

        return NextResponse.json(
            { error: "Failed to generate ID" },
            { status: 500 }
        );
    }
}