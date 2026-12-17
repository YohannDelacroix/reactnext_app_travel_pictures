import { NextRequest, NextResponse } from "next/server";
import { db } from "@/../libs/firebaseAdmin";
import { requireAdmin } from "@/../libs/requireAdmin";
import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";

// [POST] Add a new user (Auth + Firestore)
export async function POST(req: NextRequest) {
    // Restrict user creation to authenticated administrators.
    const authError = await requireAdmin(req);

    if (authError) {
        return authError;
    }

    try {
        const body = await req.json();
        const { email, password, displayName, role } = body;

        // Validate required fields.
        if (!email || !password) {
            return NextResponse.json(
                { error: "Email and password are required" },
                { status: 400 }
            );
        }

        // Prevent creating administrator accounts through this API.
        if (role === "admin") {
            return NextResponse.json(
                { error: "Creating an admin user is not allowed" },
                { status: 403 }
            );
        }

        // Create the user in Firebase Auth.
        const userRecord = await getAuth().createUser({
            email,
            password,
            displayName,
        });

        // Prepare user data for Firestore.
        const userDoc = {
            uid: userRecord.uid,
            email,
            displayName: displayName || "",
            role: "user",
            createdAt: FieldValue.serverTimestamp(),
        };

        // Save the user in Firestore.
        await db.collection("users")
            .doc(userRecord.uid)
            .set(userDoc);

        return NextResponse.json(
            {
                message: "User created successfully",
                user: userDoc,
            },
            { status: 201 }
        );
    } catch (error) {
        console.error("User creation failed:", error);

        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}