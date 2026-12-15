
/**
 * @file route.ts
 * @description API routes for handling private gallery operations
 * (GET, PUT, DELETE).
 * @author Yohann Delacroix
 * @date 2026-12-15
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/../libs/requireAdmin";
import {
    getGalleryById,
    updateGallery,
    deletePrivateGallery
} from "@/app/controllers/privateGallery";
import type { Photo } from "@/app/travelmemories/types/galleryTypes";


/**
 * Retrieves a private gallery by its ID.
 * This public endpoint only exposes photo properties
 * required by the client, excluding original image paths.
 *
 * @param req - The request containing the gallery ID.
 * @returns The filtered gallery data or an error response.
 */
export async function GET(req: Request): Promise<Response> {
    try {
        const url = new URL(req.url);
        const id = url.pathname.split("/").pop();

        if (!id) {
            return Response.json(
                { error: "Missing ID" },
                { status: 400 }
            );
        }

        // Retrieve the complete gallery from Firestore.
        const gallery = await getGalleryById(id);

        if (!gallery) {
            return Response.json(
                { error: "Gallery not found" },
                { status: 404 }
            );
        }

        // Explicitly expose only public photo properties.
        const publicPhotos: Photo[] = gallery.photos.map(
            (photo: Photo): Photo => ({
                id: photo.id,
                title: photo.title,
                resolution: photo.resolution,
                description: photo.description,
                price: photo.price,
                src: photo.src
            })
        );

        // Build the public gallery response.
        const publicGallery = {
            photos: publicPhotos,
            shootingInfo: gallery.shootingInfo,
            unitPrice: gallery.unitPrice,
            userInfo: gallery.userInfo
        };

        // Prevent caching of private gallery data.
        return Response.json(publicGallery, {
            status: 200,
            headers: {
                "Cache-Control": "no-store"
            }
        });

    } catch (error) {
        console.error("Error fetching public gallery:", error);

        return Response.json(
            { error: "Failed to retrieve gallery" },
            { status: 500 }
        );
    }
}


/**
 * Updates an existing private gallery.
 * Requires administrator privileges.
 *
 * @param req - The request containing the gallery ID and updated data.
 * @returns The updated gallery or an error response.
 */
export async function PUT(req: NextRequest): Promise<Response> {

    // Verify administrator privileges.
    const authError = await requireAdmin(req);
    if (authError) return authError;

    try {
        const url = new URL(req.url);
        const id = url.pathname.split("/").pop();

        if (!id) {
            return Response.json(
                { error: "Missing ID" },
                { status: 400 }
            );
        }

        const updatedData = await req.json();

        const result = await updateGallery(id, updatedData);

        return Response.json(result, { status: 200 });

    } catch (error) {
        console.error("Error:", error);

        return Response.json(
            {
                error: error instanceof Error
                    ? error.message
                    : "Something went wrong"
            },
            { status: 500 }
        );
    }
}

/**
 * Deletes a private gallery by its ID.
 * Requires administrator privileges.
 *
 * @param req - The request containing the gallery ID in the URL.
 * @returns A deletion confirmation or an error response.
 */
export async function DELETE(req: NextRequest): Promise<Response> {

    // Verify administrator privileges.
    const authError = await requireAdmin(req);
    if (authError) return authError;

    try {
        const url = new URL(req.url);
        const id = url.pathname.split("/").pop();

        if (!id) {
            return Response.json(
                { error: "Missing ID" },
                { status: 400 }
            );
        }

        await deletePrivateGallery(id);

        return Response.json(
            { message: "Gallery successfully deleted" },
            { status: 200 }
        );

    } catch (error) {
        console.error("Error:", error);

        return Response.json(
            {
                error: error instanceof Error
                    ? error.message
                    : "Something went wrong"
            },
            { status: 500 }
        );
    }
}
