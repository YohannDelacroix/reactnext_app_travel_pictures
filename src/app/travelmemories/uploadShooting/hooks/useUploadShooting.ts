import { useState } from "react";
import axios from "axios";
import {
    Photo,
    StoredPhoto,
    ShootingInfo,
    UserInfo,
    getEmptyShootingInfo,
    getEmptyUserInfo
} from "../../types/galleryTypes";
import { privateGallery } from "@/app/models/privateGallery";

/**
 * Represents the S3 paths returned by the upload API.
 */
interface UploadedPhotoPaths {
    paths: Record<string, string>;
    originalPaths: Record<string, string>;
}

export const useUploadShooting = () => {
    const [files, setFiles] = useState<File[]>([]);
    const [photos, setPhotos] = useState<Photo[]>([]);
    const [shootingInfo, setShootingInfo] = useState<ShootingInfo>(getEmptyShootingInfo);
    const [userInfo, setUserInfo] = useState<UserInfo>(getEmptyUserInfo);
    const [unitPrice, setUnitPrice] = useState<string>("");
    const [loading, setLoading] = useState(false);
    const [srcToFileNameMap, setSrcToFileNameMap] = useState<Map<string, string>>(new Map());

    /**
     * Handle file input change and create Photo objects
     * @param event
     */
    const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        if (event.target.files) {
            const filesArray = Array.from(event.target.files);

            const existingFileNames = new Set(
                files.map(file => file.name)
            );

            // Prevent duplicate file names.
            for (const file of filesArray) {
                if (existingFileNames.has(file.name)) {
                    alert(`Duplicate file name: ${file.name}`);
                    return;
                }

                existingFileNames.add(file.name);
            }

            // Append new files to existing ones.
            setFiles(prevFiles => [...prevFiles, ...filesArray]);

            const newMap = new Map(srcToFileNameMap);

            // Create Photo objects for each file.
            const newPhotos = filesArray.map(file => {
                const src = URL.createObjectURL(file);

                newMap.set(src, file.name);

                return {
                    id: crypto.randomUUID(),
                    title: file.name,
                    resolution: "",
                    description: "",
                    src,
                };
            });

            setSrcToFileNameMap(newMap);

            // Append new photos to existing ones.
            setPhotos(prevPhotos => [...prevPhotos, ...newPhotos]);
        }
    };

    /**
     * Handle photo information change
     */
    const handlePhotoChange = (
        index: number,
        field: keyof Photo,
        value: string | number
    ) => {
        if (!photos) return;

        const updatedPhotos = [...photos];

        updatedPhotos[index] = {
            ...updatedPhotos[index],
            [field]: value as never,
        };

        setPhotos(updatedPhotos);
    };

    /**
     * Handle shooting information change
     */
    const handleShootingInfoChange = (
        field: keyof ShootingInfo,
        value: string
    ) => {
        setShootingInfo(prev => ({
            ...prev,
            [field]: value
        }));
    };

    /**
     * Handle user information change
     */
    const handleUserInfoChange = (
        field: keyof UserInfo,
        value: string
    ) => {
        setUserInfo(prev => ({
            ...prev,
            [field]: value
        }));
    };

    const handleUnitPrice = (
        e: React.ChangeEvent<HTMLInputElement>
    ) => {
        const value = e.target.value;
        setUnitPrice(value);
    };

    /**
     * Uploads photos to AWS S3 with a given shooting ID.
     * @param shootingId - The unique ID of the shooting session
     * @returns The S3 paths of original and watermarked photos
     */
    const uploadPhotosOnS3 = async (
        shootingId: string
    ): Promise<UploadedPhotoPaths | null> => {
        if (!shootingId) {
            console.error("Error: No shooting ID provided.");
            alert("Internal error: Missing shooting ID.");
            return null;
        }

        if (files.length === 0) {
            alert("Please select at least one image.");
            return null;
        }

        const formData = new FormData();

        formData.append("shootingId", shootingId);

        files.forEach(file => {
            formData.append("photos", file);
        });

        try {
            // Upload original and watermarked photos to AWS.
            const response = await axios.post<UploadedPhotoPaths>(
                "/api/uploadPhotos",
                formData
            );

            if (response.status === 200) {
                const { paths, originalPaths } = response.data;

                if (!paths || !originalPaths) {
                    throw new Error("Missing uploaded photo paths");
                }

                // Ensure both versions exist for every uploaded file.
                for (const file of files) {
                    if (
                        !Object.prototype.hasOwnProperty.call(paths, file.name) ||
                        !Object.prototype.hasOwnProperty.call(originalPaths, file.name) ||
                        typeof paths[file.name] !== "string" ||
                        typeof originalPaths[file.name] !== "string" ||
                        !paths[file.name] ||
                        !originalPaths[file.name]
                    ) {
                        throw new Error(
                            `Missing S3 paths for file: ${file.name}`
                        );
                    }
                }

                return {
                    paths,
                    originalPaths
                };
            }
        } catch (error) {
            console.error("Upload error:", error);
            alert("Error while sending the data.");
        }

        return null;
    };

    /**
     * Saves the shooting data in Firestore.
     * @param finalShootingData - The gallery containing both photo paths
     * @returns Whether the private gallery was successfully saved
     */
    const saveShootingData = async (
        finalShootingData: privateGallery
    ): Promise<boolean> => {
        try {
            const response = await axios.post(
                "/api/privateGallery",
                finalShootingData
            );

            if (response.status === 201) {
                console.log("Shooting successfully saved");
                return true;
            } else {
                console.error("Error saving shooting:", response.data);
                alert("Failed to save shooting data.");
            }
        } catch (error) {
            console.error("Error:", error);
            alert("An error occurred while saving the shooting data.");
        }

        return false;
    };

    /**
     * @returns false if the form contains errors and must be reviewed,
     * otherwise returns true
     */
    const validateForm = () => {
        const nameRegex = /^[A-Za-zÀ-ÖØ-öø-ÿ' -]+$/;
        const emailRegex = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9-]+\.[a-zA-Z]{2,6}$/;

        if (photos.length === 0) {
            alert("You must upload at least one photo.");
            return false;
        }

        if (!shootingInfo.modelName.trim() || !nameRegex.test(shootingInfo.modelName)) {
            alert("Model Name is required and must only contain letters, spaces, apostrophes, or hyphens.");
            return false;
        }

        if (!shootingInfo.city.trim() || !nameRegex.test(shootingInfo.city)) {
            alert("City is required and must only contain letters, spaces, apostrophes, or hyphens.");
            return false;
        }

        if (!shootingInfo.country.trim() || !nameRegex.test(shootingInfo.country)) {
            alert("Country is required and must only contain letters, spaces, apostrophes, or hyphens.");
            return false;
        }

        if (!userInfo.firstName.trim() || !nameRegex.test(userInfo.firstName)) {
            alert("First Name must only contain letters, spaces, apostrophes, or hyphens.");
            return false;
        }

        if (!userInfo.lastName.trim() || !nameRegex.test(userInfo.lastName)) {
            alert("Last Name must only contain letters, spaces, apostrophes, or hyphens.");
            return false;
        }

        if (!userInfo.email.trim() || !emailRegex.test(userInfo.email)) {
            alert("Invalid email format. Please enter a valid email (example: name@domain.com).");
            return false;
        }

        if (
            !/^\d*\.?\d+$/.test(unitPrice) ||
            !Number.isFinite(Number(unitPrice)) ||
            Number(unitPrice) <= 0
        ) {
            alert("Please enter a valid positive number for unit price.");
            return false;
        }

        return true;
    };

    /**
     * Handle upload of photos to AWS and save to Firebase.
     */
    const handleUpload = async () => {
        setLoading(true);

        // Checking form validity.
        if (!validateForm()) {
            setLoading(false);
            return;
        }

        try {
            // Request a unique ID from the backend.
            const idResponse = await fetch(
                "/api/generateShootingId",
                { method: "POST" }
            );

            if (!idResponse.ok) {
                throw new Error("Failed to generate ID");
            }

            const { shootingId } = await idResponse.json();

            if (!shootingId) {
                throw new Error("Failed to generate ID");
            }

            console.log("Generated shooting ID:", shootingId);

            // Upload both versions of each photo to AWS.
            const uploadedPaths = await uploadPhotosOnS3(shootingId);

            if (!uploadedPaths) {
                throw new Error("Upload failed");
            }

            // Inject shootingId into shootingInfo.
            const updatedShootingInfo = {
                ...shootingInfo,
                id: shootingId
            };

            // Associate each photo with its original and preview paths.
            const storedPhotos: StoredPhoto[] = photos.map(photo => {
                const originalFileName = srcToFileNameMap.get(photo.src);

                if (!originalFileName) {
                    throw new Error(
                        `Missing file name for photo: ${photo.title || "Untitled"}`
                    );
                }

                const watermarkPath =
                    uploadedPaths.paths[originalFileName];

                const originalPath =
                    uploadedPaths.originalPaths[originalFileName];

                if (!watermarkPath || !originalPath) {
                    throw new Error(
                        `Missing S3 paths for photo: ${photo.title || "Untitled"}`
                    );
                }

                return {
                    ...photo,
                    src: watermarkPath,
                    originalSrc: originalPath
                };
            });

            // Construct final gallery data.
            const finalShootingData: privateGallery = {
                photos: storedPhotos,
                shootingInfo: updatedShootingInfo,
                unitPrice: Number(unitPrice),
                userInfo
            };

            const saveShooting = await saveShootingData(
                finalShootingData
            );

            if (saveShooting) {
                // Displays the imported gallery on screen and removes the form.
            }

        } catch (error) {
            console.error("Error during upload:", error);
            alert("An error occurred during upload.");
        } finally {
            setLoading(false);
        }
    };

    // Return all states and functions for use in the calling component.
    return {
        files,
        photos,
        shootingInfo,
        userInfo,
        unitPrice,
        loading,
        handleUnitPrice,
        handleFileChange,
        handlePhotoChange,
        handleShootingInfoChange,
        handleUserInfoChange,
        handleUpload,
    };
};
