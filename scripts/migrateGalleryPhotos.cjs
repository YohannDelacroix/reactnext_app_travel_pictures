
/**
 * @file migrateGalleryPhotos.cjs
 * @description Migrates existing gallery photos to the new S3 storage structure.
 *
 * ## Features:
 * - Retrieves existing photo paths from Firestore.
 * - Preserves original images without altering their quality.
 * - Generates optimized WebP previews with an adaptive watermark.
 * - Uses deterministic identifiers to ensure consistent migration paths.
 * - Supports dry-run execution before uploading files.
 * - Generates a migration report containing old and new S3 paths.
 * - Logs image sizes and compression rates.
 * - Does not delete existing files or modify Firestore documents.
 *
 * @dependencies
 * - AWS SDK for S3 interactions.
 * - Firebase Admin SDK for Firestore access.
 * - Sharp for image processing.
 * - Node.js Crypto for deterministic identifiers.
 */

const AWS = require("aws-sdk");
const admin = require("firebase-admin");
const sharp = require("sharp");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const MAX_PREVIEW_SIZE = 1600;
const PREVIEW_QUALITY = 80;

const GALLERY_ID = "5CVNqkZtkCAL4jvFRJ3I";

const SHOOTING_ID =
    "13e758f1-087e-4fa1-ac87-999e854efc90";

const BUCKET = process.env.AWS_S3_BUCKET_NAME;

const SOURCE_PREFIX =
    `privateGalleries/${SHOOTING_ID}/`;

const APPLY = process.argv.includes("--apply");

const SUPPORTED_FORMATS = {
    jpeg: {
        extension: "jpg",
        mimeType: "image/jpeg",
    },
    png: {
        extension: "png",
        mimeType: "image/png",
    },
    webp: {
        extension: "webp",
        mimeType: "image/webp",
    },
};

const s3 = new AWS.S3({
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    region: process.env.AWS_REGION,
});

/**
 * Validates the environment configuration.
 */
function validateEnvironment() {
    const requiredVariables = [
        "AWS_ACCESS_KEY_ID",
        "AWS_SECRET_ACCESS_KEY",
        "AWS_REGION",
        "AWS_S3_BUCKET_NAME",
        "FIREBASE_PROJECT_ID",
        "FIREBASE_CLIENT_EMAIL",
        "FIREBASE_PRIVATE_KEY",
    ];

    for (const variable of requiredVariables) {
        if (!process.env[variable]) {
            throw new Error(
                `Missing environment variable: ${variable}`
            );
        }
    }

    if (BUCKET !== "travelmemories") {
        throw new Error("Unexpected S3 bucket");
    }
}

/**
 * Initializes Firebase Admin.
 */
function initializeFirebase() {
    if (!admin.apps.length) {
        admin.initializeApp({
            credential: admin.credential.cert({
                projectId: process.env.FIREBASE_PROJECT_ID,
                clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                privateKey: process.env.FIREBASE_PRIVATE_KEY
                    .replace(/\\n/g, "\n"),
            }),
        });
    }

    return admin.firestore();
}

/**
 * Generates a stable identifier from the original S3 key.
 */
function generatePhotoId(objectKey) {
    return createHash("sha256")
        .update(objectKey)
        .digest("hex")
        .slice(0, 32);
}

/**
 * Generates an optimized WebP preview with an adaptive watermark.
 */
async function generateWatermarkedPreview(fileBuffer) {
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

    const strokeWidth = Math.max(
        0.5,
        fontSize * 0.025
    );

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
}

/**
 * Uploads a file to S3 without setting an ACL.
 */
async function uploadToS3(buffer, objectKey, mimeType) {
    await s3.upload({
        Bucket: BUCKET,
        Key: objectKey,
        Body: buffer,
        ContentType: mimeType,
    }).promise();
}

/**
 * Migrates a single photo.
 */
async function migratePhoto(photo, sourceKey) {
    console.info(`\nProcessing: ${sourceKey}`);

    const originalObject = await s3.getObject({
        Bucket: BUCKET,
        Key: sourceKey,
    }).promise();

    if (!originalObject.Body) {
        throw new Error(`Empty S3 object: ${sourceKey}`);
    }

    const originalBuffer = Buffer.from(
        originalObject.Body
    );

    const metadata = await sharp(
        originalBuffer
    ).metadata();

    const format = SUPPORTED_FORMATS[metadata.format];

    if (!format) {
        throw new Error(
            `Unsupported image format: ${metadata.format}`
        );
    }

    const photoId = generatePhotoId(sourceKey);

    const originalKey =
        `${SOURCE_PREFIX}originals/` +
        `${photoId}.${format.extension}`;

    const watermarkKey =
        `${SOURCE_PREFIX}watermark/` +
        `${photoId}.webp`;

    const previewBuffer =
        await generateWatermarkedPreview(originalBuffer);

    if (APPLY) {
        await uploadToS3(
            originalBuffer,
            originalKey,
            format.mimeType
        );

        await uploadToS3(
            previewBuffer,
            watermarkKey,
            "image/webp"
        );
    }

    const reduction = Number(
        (
            (1 - previewBuffer.length /
                originalBuffer.length) * 100
        ).toFixed(2)
    );

    console.info({
        originalSizeKB: Math.round(
            originalBuffer.length / 1024
        ),
        previewSizeKB: Math.round(
            previewBuffer.length / 1024
        ),
        reduction: `${reduction}%`,
        originalKey,
        watermarkKey,
        uploaded: APPLY,
    });

    return {
        photoId: photo.id,
        oldSrc: photo.src,
        newSrc: watermarkKey,
        originalSrc: originalKey,
        originalSize: originalBuffer.length,
        previewSize: previewBuffer.length,
        reduction,
    };
}

/**
 * Executes the gallery migration.
 */
async function migrateGallery() {
    validateEnvironment();

    const db = initializeFirebase();

    console.info("Starting gallery migration");
    console.info(`Gallery: ${GALLERY_ID}`);
    console.info(`Bucket: ${BUCKET}`);
    console.info(
        `Mode: ${APPLY ? "APPLY" : "DRY RUN"}`
    );

    const gallerySnapshot = await db
        .collection("privateGallery")
        .doc(GALLERY_ID)
        .get();

    if (!gallerySnapshot.exists) {
        throw new Error("Gallery not found");
    }

    const gallery = gallerySnapshot.data();

    if (
        !Array.isArray(gallery.photos) ||
        gallery.photos.length === 0
    ) {
        throw new Error("No photos found");
    }

    // Validate all source paths before processing.
    const sources = gallery.photos.map((photo) => {
        if (
            typeof photo.id !== "string" ||
            typeof photo.src !== "string"
        ) {
            throw new Error("Invalid photo data");
        }

        const sourceKey = photo.src.replace(/^\/+/, "");

        if (
            !sourceKey.startsWith(SOURCE_PREFIX) ||
            !sourceKey.slice(SOURCE_PREFIX.length) ||
            sourceKey.slice(SOURCE_PREFIX.length)
                .includes("/")
        ) {
            throw new Error(
                `Unexpected source path: ${sourceKey}`
            );
        }

        return { photo, sourceKey };
    });

    console.info(`Photos found: ${sources.length}`);

    const results = [];

    for (const { photo, sourceKey } of sources) {
        const result = await migratePhoto(
            photo,
            sourceKey
        );

        results.push(result);
    }

    const totalOriginalSize = results.reduce(
        (total, photo) => total + photo.originalSize,
        0
    );

    const totalPreviewSize = results.reduce(
        (total, photo) => total + photo.previewSize,
        0
    );

    const totalReduction = Number(
        (
            (1 - totalPreviewSize /
                totalOriginalSize) * 100
        ).toFixed(2)
    );

    const report = {
        galleryId: GALLERY_ID,
        shootingId: SHOOTING_ID,
        executedAt: new Date().toISOString(),
        dryRun: !APPLY,
        photoCount: results.length,
        totalOriginalSize,
        totalPreviewSize,
        totalReduction,
        photos: results,
    };

    const reportPath = path.join(
        __dirname,
        APPLY
            ? "migration-report.json"
            : "migration-dry-run.json"
    );

    fs.writeFileSync(
        reportPath,
        JSON.stringify(report, null, 4)
    );

    console.info("\nMigration completed successfully");
    console.info(`Photos processed: ${results.length}`);
    console.info(`Total reduction: ${totalReduction}%`);
    console.info(`Report: ${reportPath}`);
    console.info("Firestore documents unchanged");
    console.info("Existing S3 files preserved");
}

migrateGallery()
    .catch((error) => {
        console.error("Migration failed:", error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await Promise.all(
            admin.apps.map((app) => app.delete())
        );
    });
