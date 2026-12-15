
/**
 * @file galleryTypes.ts
 * @description Declares interfaces used for gallery data management
 * on the client side and for photo storage.
 */

/**
 * Represents a photo displayed in the gallery.
 */
export interface Photo {
    id: string;
    title?: string;
    resolution?: string;   // Optional resolution of the photo (e.g., "1920x1080")
    description?: string;
    price?: number;
    src: string;           // S3 path of the watermarked preview
}

/**
 * Represents a photo stored in the database.
 * The original image path must not be exposed through public APIs.
 */
export interface StoredPhoto extends Photo {
    originalSrc: string;   // S3 path of the original image
}

/**
 * 
 * @returns an empty Photo object
 */
export const getEmptyPhoto = (): Photo => ({
    id: crypto.randomUUID(),
    title: "",
    resolution: "",
    description: "",
    src: ""
});

/**
 * Contains information about the photo shoot.
 */
export interface ShootingInfo {
    id: string;
    modelName: string;    // Name of the model in the shoot
    country: string;
    city: string;
}

/**
 * 
 * @returns an empty ShootingInfo object
 */
export const getEmptyShootingInfo = (): ShootingInfo => ({
    id: "",
    modelName: "",
    country: "",
    city: ""
});

/**
 * Represents user information.
 */
export interface UserInfo {
    lastName: string;
    firstName: string;
    email: string;
}

/**
 * 
 * @returns an empty UserInfo object
 */
export const getEmptyUserInfo = (): UserInfo => ({
    lastName: "",
    firstName: "",
    email: "",
});

/**
 * Represents the session information, including photos and shooting details.
 */
export interface sessionInfo {
    photos: Photo[];                // Array of photos in the session
    shootingInfo: ShootingInfo;     // Details of the photo shoot
}
