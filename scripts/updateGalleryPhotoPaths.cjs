
/**
 * @file updateGalleryPhotoPaths.cjs
 * @description Updates Firestore photo paths using the S3 migration report.
 *
 * Features:
 * - Validates the migration report and existing gallery data.
 * - Verifies migrated S3 objects.
 * - Preserves photo identifiers and metadata.
 * - Creates a backup before updating Firestore.
 * - Supports dry-run execution by default.
 * - Prevents concurrent document updates.
 *
 * @author Yohann Delacroix
 * @date 2026-12-15
 */

const AWS = require("aws-sdk");
const admin = require("firebase-admin");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const GALLERY_ID = "5CVNqkZtkCAL4jvFRJ3I";

const SHOOTING_ID =
    "13e758f1-087e-4fa1-ac87-999e854efc90";

const BUCKET = process.env.AWS_S3_BUCKET_NAME;

const SOURCE_PREFIX =
    `privateGalleries/${SHOOTING_ID}/`;

const APPLY = process.argv.includes("--apply");

const REPORT_PATH = path.join(
    __dirname,
    "migration-report.json"
);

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
 * Initializes the S3 client.
 */
function initializeS3() {
    return new AWS.S3({
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
        region: process.env.AWS_REGION,
    });
}

/**
 * Loads and validates the S3 migration report.
 */
function loadMigrationReport() {
    if (!fs.existsSync(REPORT_PATH)) {
        throw new Error("Migration report not found");
    }

    const report = JSON.parse(
        fs.readFileSync(REPORT_PATH, "utf8")
    );

    if (
        report.galleryId !== GALLERY_ID ||
        report.shootingId !== SHOOTING_ID
    ) {
        throw new Error("Unexpected gallery or shooting ID");
    }

    if (report.dryRun !== false) {
        throw new Error(
            "The report must come from an applied migration"
        );
    }

    if (
        !Array.isArray(report.photos) ||
        report.photoCount !== report.photos.length ||
        report.photoCount !== 12
    ) {
        throw new Error("Invalid photo count");
    }

    const photoIds = new Set();

    for (const photo of report.photos) {
        if (
            typeof photo.photoId !== "string" ||
            typeof photo.oldSrc !== "string" ||
            typeof photo.newSrc !== "string" ||
            typeof photo.originalSrc !== "string"
        ) {
            throw new Error("Invalid migration entry");
        }

        if (photoIds.has(photo.photoId)) {
            throw new Error(
                `Duplicate photo ID: ${photo.photoId}`
            );
        }

        photoIds.add(photo.photoId);

        // Validate the legacy source path.
        const sourceKey = photo.oldSrc.replace(/^\/+/, "");

        if (
            !sourceKey.startsWith(SOURCE_PREFIX) ||
            !sourceKey.slice(SOURCE_PREFIX.length) ||
            sourceKey.slice(SOURCE_PREFIX.length).includes("/")
        ) {
            throw new Error(
                `Unexpected source path: ${sourceKey}`
            );
        }

        // Recompute the deterministic storage identifier.
        const hash = createHash("sha256")
            .update(sourceKey)
            .digest("hex")
            .slice(0, 32);

        const expectedPreview =
            `${SOURCE_PREFIX}watermark/${hash}.webp`;

        const validOriginals = ["jpg", "png", "webp"]
            .map(extension =>
                `${SOURCE_PREFIX}originals/${hash}.${extension}`
            );

        if (
            photo.newSrc !== expectedPreview ||
            !validOriginals.includes(photo.originalSrc)
        ) {
            throw new Error(
                `Unexpected destination paths: ${photo.photoId}`
            );
        }
    }

    return report;
}

/**
 * Verifies that an S3 object exists and has the expected size.
 */
async function verifyS3Object(s3, key, expectedSize) {
    const object = await s3.headObject({
        Bucket: BUCKET,
        Key: key,
    }).promise();

    if (
        !Number.isSafeInteger(expectedSize) ||
        expectedSize <= 0 ||
        object.ContentLength !== expectedSize
    ) {
        throw new Error(
            `Unexpected S3 object size: ${key}`
        );
    }

    console.info(`S3 verified: ${key}`);
}

/**
 * Builds the updated photo array without altering metadata.
 */
function buildUpdatedPhotos(gallery, report) {
    if (
        !Array.isArray(gallery.photos) ||
        gallery.photos.length !== report.photoCount
    ) {
        throw new Error("Firestore photo count mismatch");
    }

    const migrationMap = new Map(
        report.photos.map(photo => [
            photo.photoId,
            photo,
        ])
    );

    const processedIds = new Set();

    return gallery.photos.map(photo => {
        const migration = migrationMap.get(photo.id);

        if (!migration || processedIds.has(photo.id)) {
            throw new Error(
                `Invalid photo ID: ${photo.id}`
            );
        }

        processedIds.add(photo.id);

        // Support safe re-execution after a successful migration.
        const alreadyMigrated =
            photo.src === migration.newSrc &&
            photo.originalSrc === migration.originalSrc;

        if (alreadyMigrated) {
            console.info(
                `Already migrated: ${photo.id}`
            );

            return photo;
        }

        // Prevent overwriting unexpected photo paths.
        if (
            photo.src !== migration.oldSrc ||
            (
                photo.originalSrc !== undefined &&
                photo.originalSrc !== migration.originalSrc
            )
        ) {
            throw new Error(
                `Firestore path mismatch: ${photo.id}`
            );
        }

        console.info({
            photoId: photo.id,
            oldSrc: photo.src,
            newSrc: migration.newSrc,
            originalSrc: migration.originalSrc,
        });

        return {
            ...photo,
            src: migration.newSrc,
            originalSrc: migration.originalSrc,
        };
    });
}

/**
 * Creates a local backup of the original Firestore document.
 */
function backupGallery(gallery) {
    const backupDirectory = path.join(
        __dirname,
        "backups"
    );

    fs.mkdirSync(backupDirectory, {
        recursive: true,
    });

    const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-");

    const backupPath = path.join(
        backupDirectory,
        `${GALLERY_ID}-${timestamp}.json`
    );

    fs.writeFileSync(
        backupPath,
        JSON.stringify(gallery, null, 4),
        { flag: "wx" }
    );

    console.info(`Backup created: ${backupPath}`);

    return backupPath;
}

/**
 * Executes the Firestore photo path migration.
 */
async function updateGalleryPhotoPaths() {
    validateEnvironment();

    const report = loadMigrationReport();
    const db = initializeFirebase();
    const s3 = initializeS3();

    console.info("Starting Firestore migration");
    console.info(`Gallery: ${GALLERY_ID}`);
    console.info(`Bucket: ${BUCKET}`);
    console.info(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);

    const galleryRef = db
        .collection("privateGallery")
        .doc(GALLERY_ID);

    const snapshot = await galleryRef.get();

    if (!snapshot.exists) {
        throw new Error("Gallery not found");
    }

    const gallery = snapshot.data();

    // Validate all Firestore photo mappings.
    const updatedPhotos = buildUpdatedPhotos(
        gallery,
        report
    );

    // Verify every migrated object before writing to Firestore.
    for (const photo of report.photos) {
        await verifyS3Object(
            s3,
            photo.newSrc,
            photo.previewSize
        );

        await verifyS3Object(
            s3,
            photo.originalSrc,
            photo.originalSize
        );
    }

    console.info("\nAll S3 objects verified");
    console.info(`Photos validated: ${updatedPhotos.length}`);

    const changedPhotos = updatedPhotos.filter(
        (photo, index) =>
            photo.src !== gallery.photos[index].src ||
            photo.originalSrc !==
                gallery.photos[index].originalSrc
    ).length;

    console.info(`Photos to update: ${changedPhotos}`);

    if (!APPLY) {
        console.info("\nDry run completed successfully");
        console.info("Firestore documents unchanged");
        console.info("S3 objects unchanged");
        return;
    }

    if (changedPhotos === 0) {
        console.info("Gallery already migrated");
        return;
    }

    // Create a backup before modifying Firestore.
    backupGallery(gallery);

    // Update only the photo array.
    // Reject the update if the document has changed.
    await galleryRef.update(
        {
            photos: updatedPhotos,
        },
        {
            lastUpdateTime: snapshot.updateTime,
        }
    );

    console.info("\nFirestore migration completed");
    console.info(`Photos updated: ${changedPhotos}`);
    console.info("Existing S3 objects preserved");
}

updateGalleryPhotoPaths()
    .catch(error => {
        console.error(
            "Firestore migration failed:",
            error.message
        );

        process.exitCode = 1;
    })
    .finally(async () => {
        await Promise.all(
            admin.apps.map(app => app.delete())
        );
    });
