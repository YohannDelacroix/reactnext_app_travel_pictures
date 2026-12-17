/**
 * @file uploadPhotos.ts
 * @description This API route handles the upload of photos to AWS S3. It stores both the original and optimized watermarked versions of the images.
 *
 * ## Features:
 * - Uploads original images to S3 under the "originals" folder without altering their quality.
 * - Generates watermarked images with the text "Travel Memories" placed at the center.
 * - Automatically adapts the watermark size to the image dimensions.
 * - Resizes watermarked images to a maximum of 1600 pixels while preserving their aspect ratio.
 * - Converts watermarked images to WebP format with a quality setting of 80%.
 * - Uploads watermarked images to S3 under the "watermark" folder.
 * - Uses a shared UUID to associate each original image with its watermarked version.
 * - Validates file formats, file sizes and the number of uploaded photos.
 * - Processes images sequentially to limit memory usage during image processing.
 * - Returns the S3 paths of both original and watermarked images.
 * - Logs image sizes and compression rates for performance monitoring.
 *
 * ## Accessing Images:
 * - The response includes paths to the watermarked images through the "paths" property.
 * - The response includes paths to the original images through the "originalPaths" property.
 * - Both versions share the same UUID but may have different file extensions.
 * - Original images are intended to be accessible only after payment verification.
 *
 * @dependencies
 * - AWS SDK for S3 interactions.
 * - Sharp for image processing (watermarking, resizing and compression).
 * - Node.js Crypto for UUID generation.
 */


import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/../libs/requireAdmin";
import { randomUUID } from "node:crypto";
import { s3 } from "@/../libs/awsConfig";
import sharp from "sharp";

export const runtime = "nodejs";

const MAX_PREVIEW_SIZE = 1600;
const PREVIEW_QUALITY = 80;
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_FILES = 20;

const SUPPORTED_FORMATS: Record<string, string> = {
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
};

/**
 * Uploads an image to the private S3 bucket.
 */
const uploadToS3 = async (
    fileBuffer: Buffer,
    objectKey: string,
    mimeType: string
): Promise<string> => {
    const bucket = process.env.AWS_S3_BUCKET_NAME;

    if (!bucket) {
        throw new Error("Missing AWS_S3_BUCKET_NAME");
    }

    const uploadResult = await s3.upload({
        Bucket: bucket,
        Key: objectKey,
        Body: fileBuffer,
        ContentType: mimeType,
    }).promise();

    return uploadResult.Key;
};

/**
 * Generates an optimized WebP preview with an adaptive watermark.
 */
const generateWatermarkedPreview = async (
    fileBuffer: Buffer
): Promise<Buffer> => {
    const { data, info } = await sharp(fileBuffer)
        .rotate()
        .resize({
            width: MAX_PREVIEW_SIZE,
            height: MAX_PREVIEW_SIZE,
            fit: "inside",
            withoutEnlargement: true,
        })
        .toBuffer({ resolveWithObject: true });

    const width = info.width;
    const height = info.height;

    const fontSize = Math.max(
        1,
        Math.round(Math.min(width, height) * 0.065)
    );

    const strokeWidth = Math.max(0.5, fontSize * 0.025);

    const watermark = Buffer.from(`
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width="${width}"
            height="${height}"
            viewBox="0 0 ${width} ${height}"
        >
            <text
                x="50%"
                y="50%"
                dominant-baseline="middle"
                text-anchor="middle"
                font-size="${fontSize}"
                font-family="Arial, Helvetica, sans-serif"
                font-weight="700"
                fill="white"
                stroke="black"
                stroke-width="${strokeWidth}"
                opacity="0.5"
            >
                Travel Memories
            </text>
        </svg>
    `);

    return sharp(data)
        .composite([
            {
                input: watermark,
                gravity: "center",
            },
        ])
        .webp({
            quality: PREVIEW_QUALITY,
        })
        .toBuffer();
};

/**
 * Uploads original images and their optimized previews to S3.
 */
export async function POST(request: NextRequest) {
    // Restrict photo uploads to authenticated administrators.
    const authError = await requireAdmin(request);

    if (authError) {
        return authError;
    }

    try {
        const formData = await request.formData();

        const shootingId = formData.get("shootingId");
        const entries = formData.getAll("photos");

        if (
            typeof shootingId !== "string" ||
            !/^[a-zA-Z0-9_-]{1,128}$/.test(shootingId)
        ) {
            return NextResponse.json(
                { error: "Invalid shooting ID" },
                { status: 400 }
            );
        }

        if (
            entries.length === 0 ||
            entries.length > MAX_FILES
        ) {
            return NextResponse.json(
                { error: "Invalid number of photos" },
                { status: 400 }
            );
        }

        const files: File[] = [];
        const fileNames = new Set<string>();

        // Validate files before uploading anything.
        for (const entry of entries) {
            if (typeof entry === "string") {
                return NextResponse.json(
                    { error: "Invalid file" },
                    { status: 400 }
                );
            }

            if (
                entry.size === 0 ||
                entry.size > MAX_FILE_SIZE
            ) {
                return NextResponse.json(
                    { error: "Invalid file size" },
                    { status: 400 }
                );
            }

            if (
                !Object.values(SUPPORTED_FORMATS).includes(
                    entry.type
                )
            ) {
                return NextResponse.json(
                    { error: "Unsupported image type" },
                    { status: 400 }
                );
            }

            if (fileNames.has(entry.name)) {
                return NextResponse.json(
                    { error: "Duplicate file names" },
                    { status: 400 }
                );
            }

            fileNames.add(entry.name);
            files.push(entry);
        }

        const uploadedPaths: Record<string, string> =
            Object.create(null);

        const originalPaths: Record<string, string> =
            Object.create(null);

        // Process images sequentially to limit memory usage.
        for (const file of files) {
            const fileBuffer = Buffer.from(
                await file.arrayBuffer()
            );

            const metadata = await sharp(fileBuffer).metadata();

            const format = metadata.format;

            if (
                !format ||
                !Object.hasOwn(SUPPORTED_FORMATS, format) ||
                SUPPORTED_FORMATS[format] !== file.type
            ) {
                return NextResponse.json(
                    { error: "Invalid image format" },
                    { status: 400 }
                );
            }

            // Both versions share the same unique identifier.
            const photoId = randomUUID();

            const extension = format === "jpeg"
                ? "jpg"
                : format;

            const originalKey =
                `privateGalleries/${shootingId}/originals/` +
                `${photoId}.${extension}`;

            const watermarkKey =
                `privateGalleries/${shootingId}/watermark/` +
                `${photoId}.webp`;

            // Generate the preview before uploading.
            const watermarkedBuffer =
                await generateWatermarkedPreview(fileBuffer);

            const originalPath = await uploadToS3(
                fileBuffer,
                originalKey,
                SUPPORTED_FORMATS[format]
            );

            const watermarkPath = await uploadToS3(
                watermarkedBuffer,
                watermarkKey,
                "image/webp"
            );

            uploadedPaths[file.name] = watermarkPath;
            originalPaths[file.name] = originalPath;

            console.info("[S3] Photo uploaded", {
                shootingId,
                photoId,
                originalSize: fileBuffer.length,
                previewSize: watermarkedBuffer.length,
                reduction: `${Math.round(
                    (1 - watermarkedBuffer.length /
                        fileBuffer.length) * 100
                )}%`,
            });
        }

        return NextResponse.json(
            {
                paths: uploadedPaths,
                originalPaths,
            },
            { status: 200 }
        );
    } catch (error) {
        console.error("[S3] Photo upload failed", error);

        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

