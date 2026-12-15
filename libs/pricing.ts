import "server-only";

const DEGRESSIVE_FACTOR = 0.85;

/**
 * Calculates the total price in cents using
 * the degressive pricing algorithm.
 *
 * @param totalPhotos - Total number of photos in the gallery.
 * @param selectedPhotos - Number of selected photos.
 * @param basePrice - Initial unit price in euros.
 * @returns Total price in cents.
 */
export function calculateTotalPrice(
    totalPhotos: number,
    selectedPhotos: number,
    basePrice: number
): number {
    let totalCents = 0;

    for (let i = 0; i < selectedPhotos; i++) {
        const price = i === 0
            ? basePrice
            : basePrice - basePrice * Math.pow(
                DEGRESSIVE_FACTOR,
                totalPhotos - i
            );

        totalCents += Math.round(price * 100);
    }

    return totalCents;
}