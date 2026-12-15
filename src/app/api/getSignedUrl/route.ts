
import { NextRequest, NextResponse } from "next/server";
import { s3 } from "@/../libs/awsConfig";
import { requireAdmin } from "@/../libs/requireAdmin";

/**
 * Public S3 key pattern for watermarked gallery previews.
 */
const WATERMARK_PATTERN =
    /^privateGalleries\/[a-zA-Z0-9-]+\/watermark\/[a-zA-Z0-9_-]+\.webp$/;

/**
 * Protected S3 key pattern for original gallery photos.
 */
const ORIGINAL_PATTERN =
    /^privateGalleries\/[a-zA-Z0-9-]+\/originals\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i;

/**
 * Protected S3 key pattern for legacy gallery photos.
 */
const LEGACY_PATTERN =
    /^privateGalleries\/[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/i;

/**
 * Generates a signed URL for an authorized Amazon S3 object.
 *
 * @param objectKey - The validated S3 object key.
 * @returns The generated signed URL.
 */
const generateSignedUrl = async (
    objectKey: string
): Promise<string> => {

    const params = {
        Bucket: process.env.AWS_S3_BUCKET_NAME as string,
        Key: objectKey,
        Expires: 3600,
    };

    return s3.getSignedUrlPromise("getObject", params);
};

/**
 * Next.js API Route to get a signed URL.
 *
 * Watermarked previews are publicly accessible.
 * Original and legacy photos require administrator privileges.
 */
export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);
        const fileName = searchParams.get("fileName");

        // Validate the required query parameter.
        if (!fileName || !fileName.replace(/^\/+/, "")) {
            return NextResponse.json(
                { error: "File name is missing" },
                { status: 400 }
            );
        }

        // Normalize the S3 object key.
        const objectKey = fileName.replace(/^\/+/, "");

        // Identify the requested photo category.
        const isWatermark =
            WATERMARK_PATTERN.test(objectKey);

        const isOriginal =
            ORIGINAL_PATTERN.test(objectKey);

        const isLegacy =
            LEGACY_PATTERN.test(objectKey);

        // Reject unsupported S3 object paths.
        if (!isWatermark && !isOriginal && !isLegacy) {
            return NextResponse.json(
                { error: "Access denied" },
                { status: 403 }
            );
        }

        // Protect original and legacy photos.
        if (!isWatermark) {
            const authError = await requireAdmin(request);

            if (authError) {
                return authError;
            }
        }

        // Generate the signed URL only after authorization.
        const signedUrl = await generateSignedUrl(objectKey);

        return NextResponse.json(
            { url: signedUrl },
            {
                status: 200,
                headers: {
                    "Cache-Control": "no-store",
                },
            }
        );

    } catch (error) {
        console.error(
            "Error during signed URL generation:",
            error
        );

        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
