
import { NextResponse } from "next/server";
import { s3 } from "@/../libs/awsConfig";

/**
 * Generates a signed URL for an Amazon S3 object.
 */
const generateSignedUrl = async (fileName: string): Promise<string> => {
    // Remove leading slashes from the S3 object key
    const objectKey = fileName.replace(/^\/+/, "");

    const params = {
        Bucket: process.env.AWS_S3_BUCKET_NAME as string,
        Key: objectKey,
        Expires: 3600,
    };

    console.log("Request to S3 with:", params);

    return s3.getSignedUrlPromise("getObject", params);
};

/**
 * Next.js API Route to get a signed URL.
 */
export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const fileName = searchParams.get("fileName");

        if (!fileName || !fileName.replace(/^\/+/, "")) {
            return NextResponse.json(
                { error: "File name is missing" },
                { status: 400 }
            );
        }

        const signedUrl = await generateSignedUrl(fileName);

        return NextResponse.json(
            { url: signedUrl },
            { status: 200 }
        );
    } catch (error) {
        console.error("Error during signed URL generation:", error);

        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
