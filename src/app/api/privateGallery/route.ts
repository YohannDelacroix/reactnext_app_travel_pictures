/**
 * @file route.ts
 * @description API routes for creating and retrieving private galleries.
 * @author Yohann Delacroix
 * @date 2026-12-15
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/../libs/requireAdmin";
import {
    addPrivateGallery,
    getPrivateGallery
} from "@/app/controllers/privateGallery";

import { privateGallery } from "@/app/models/privateGallery";
import { ErrorTypes } from "@/types/errorTypes";

/**
 * Creates a new private gallery.
 * Requires administrator privileges.
 *
 * @param req - The request containing a privateGallery object.
 * @returns A success or failure response.
 */
export async function POST(req: NextRequest): Promise<Response> {

    // Verify administrator privileges.
    const authError = await requireAdmin(req);
    if (authError) return authError;

    try {
        const body = await req.json() as privateGallery;

        if (!body) {
            return Response.json(
                { error: "Missing required fields" },
                { status: 400 }
            );
        }

        const response = await addPrivateGallery(body);

        return Response.json(
            { message: "Gallery added", id: response.id },
            { status: 201 }
        );

    } catch (error) {
        console.error("Error adding gallery:", error);

        if (error instanceof Error) {
            if (error.message === ErrorTypes.GALLERY_ALREADY_EXISTS) {
                return Response.json(
                    { error: "Gallery with this ID already exists" },
                    { status: 400 }
                );
            }
        }

        return Response.json(
            { error: "Something went wrong" },
            { status: 500 }
        );
    }
}

/**
 * Retrieves all private galleries.
 * Requires administrator privileges.
 *
 * @param req - The incoming HTTP request.
 * @returns All private galleries or an error response.
 */
export async function GET(req: NextRequest): Promise<Response> {

    // Verify administrator privileges.
    const authError = await requireAdmin(req);
    if (authError) return authError;

    try {
        const galleries = await getPrivateGallery();

        return Response.json(galleries, { status: 200 });

    } catch (error) {
        return Response.json(
            { error: (error as Error).message },
            { status: 500 }
        );
    }
}
