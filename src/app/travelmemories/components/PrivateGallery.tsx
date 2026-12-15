
"use client";

import React, { useEffect, useState } from "react";
import CardImage from "@/app/travelmemories/components/CardImage/CardImage";
import staticPrivateGallery from "@/../data/staticPrivateGallery.json";
import { parentSrcType } from "../types/parentSrcType";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, persistor, resetAll, RootState } from "../store/store";
import { setSessionInfo } from "../store/gallerySlice";
import { setCart } from "../store/cartSlice";
import LinkButton, { buttonType } from "./LinkButton";
import { FaRegTrashAlt } from "react-icons/fa";
import ShoppingGallery from "./ShoppingGallery";
import { setUserInfo } from "../store/userSlice";
import { Trans, useTranslation } from "react-i18next";
import axios from "axios";
import Loading from "./Loading/Loading";
import { useRouter } from "next/navigation";
import { DOMAIN_PATH, PATH_LANDING_TRAVEL_MEMORIES } from "@/constants/paths";
import { DEMO_GALLERY_ID } from "@/constants/demo";
import Modal from "./Modal";

/**
 * Displays the private gallery associated with the provided ID.
 * Gallery data can be loaded from a static JSON file or Firestore.
 */
const PrivateGallery = ({ id }: { id: string }) => {
    const parentSrc = parentSrcType.PRIVATE_GALLERY;

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const dispatch = useDispatch<AppDispatch>();
    const router = useRouter();

    const photos = useSelector(
        (state: RootState) => state.gallery.photos
    );

    const { city, country, modelName } = useSelector(
        (state: RootState) => state.gallery.shootingInfo
    );

    // Enable translations
    useTranslation();

    useEffect(() => {
        let cancelled = false;

        /**
         * Loads gallery data and initializes the Redux store.
         */
        const fetchGalleryData = async () => {
            setLoading(true);
            setError(null);

            try {
                let data;

                if (process.env.NEXT_PUBLIC_STATIC_MODE === "true") {
                    // Validate the ID before loading static data
                    if (!DEMO_GALLERY_ID || id !== DEMO_GALLERY_ID) {
                        throw new Error("Invalid gallery ID");
                    }

                    data = staticPrivateGallery;
                } else {
                    // Retrieve the gallery from Firestore
                    const response = await axios.get(
                        `${DOMAIN_PATH}api/privateGallery/${encodeURIComponent(id)}`
                    );

                    data = response.data;
                }

                if (cancelled) return;

                // Update user information
                dispatch(setUserInfo(data.userInfo));

                // Update gallery information
                dispatch(
                    setSessionInfo({
                        galleryId: id,
                        photos: data.photos,
                        shootingInfo: data.shootingInfo,
                    })
                );

                // Initialize cart pricing
                dispatch(
                    setCart({
                        basePrice: data.unitPrice,
                        numberOfPhotos: data.photos.length,
                    })
                );
            } catch (err) {
                if (cancelled) return;

                console.error("Error fetching gallery:", err);

                // Reset previously loaded gallery data
                try {
                    await persistor.purge();

                    if (!cancelled) {
                        dispatch(resetAll());
                    }
                } catch (resetError) {
                    console.error("Error resetting store:", resetError);
                }

                if (!cancelled) {
                    setError("Failed to fetch gallery data.");
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        fetchGalleryData();

        return () => {
            cancelled = true;
        };
    }, [dispatch, id]);

    // Display the loading spinner
    if (loading) {
        return <Loading />;
    }

    // Display an error modal if the gallery cannot be loaded
    if (error) {
        const handleRedirect = () => {
            router.push(PATH_LANDING_TRAVEL_MEMORIES);
        };

        return (
            <Modal isOpen={true} handleClose={handleRedirect}>
                <div className="flex flex-col justify-around items-center min-h-full text-center">
                    <p>
                        <Trans
                            i18nKey="privateGallery.loadError"
                            defaults="Unable to load this private gallery."
                        />
                    </p>

                    <button
                        className="block w-[33%] px-1 py-[0.5em] bg-[#B4E1B9] hover:brightness-95 transition-all"
                        onClick={handleRedirect}
                    >
                        <Trans
                            i18nKey="privateGallery.retry"
                            defaults="Retry"
                        />
                    </button>
                </div>
            </Modal>
        );
    }

    return (
        <form className="flex flex-col gap-y-2">
            <h2 className="text-[4vw] font-bold">
                <Trans
                    defaults="Welcome to your private gallery!"
                    i18nKey="privateGallery.title"
                />
            </h2>

            <p>
                <Trans
                    i18nKey="privateGallery.p1"
                    defaults="You can watch and enjoy the pictures of your last trip in <b>{{city}}</b>, <b>{{country}}</b>."
                    values={{ city, country }}
                    components={{ 1: <b />, 3: <b /> }}
                />
            </p>

            <p>
                <Trans
                    i18nKey="privateGallery.p2"
                    defaults="Now, review the gallery and select the pictures you want to buy and keep forever. The more you buy, the more the price decreases."
                />
            </p>

            <p>
                <Trans
                    i18nKey="privateGallery.p3"
                    defaults="I really thank you {{modelName}} because you help me living and i hope you will find it incredible !"
                    values={{ modelName }}
                />
            </p>

            <LinkButton type={buttonType.CLEAR}>
                <span>
                    <FaRegTrashAlt />
                </span>

                <Trans
                    i18nKey="privateGallery.clear"
                    defaults="Clear Selection"
                />
            </LinkButton>

            <ShoppingGallery parentSrc={parentSrc}>
                {photos.map((photo, index) => (
                    <CardImage
                        parentSrc={parentSrc}
                        photo={photo}
                        key={photo.id}
                        index={index}
                    />
                ))}
            </ShoppingGallery>
        </form>
    );
};

export default PrivateGallery;
