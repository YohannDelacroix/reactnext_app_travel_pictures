"use client"
import React from 'react'
import TravelMemoriesAccessForm from './TravelMemoriesAccessForm'
import { Trans, useTranslation } from 'react-i18next'
import { DEMO_MODE, DEMO_GALLERY_ID } from "@/constants/demo";

const LandingTravelMemories = () => {
    //Declare the hook translation, enabling <Trans> to work correctly
    useTranslation();

    return (
        <div className="flex flex-col items-center justify-center min-h-full text-center">
            <div className="max-w-xl w-full bg-white shadow-lg p-8 rounded-2xl text-center">
                <h1 className="text-4xl text-[#a6c9e2] mb-4 font-extrabold">
                    <Trans
                        i18nKey="landingPage.title"
                        defaults="Get Your Travel Memories!"
                    />
                </h1>

                <p className="text-gray-600 mb-6">
                    <Trans
                        i18nKey="landingPage.description"
                        defaults="Did you just meet one of our photographers on the street? Gain access to the photos they took of you by entering the ID you received in your inbox!"
                    />
                </p>

                {DEMO_MODE && (
                    <div className="mb-6 p-4 bg-[#f0f7fc] border border-[#a6c9e2] rounded-xl text-sm text-[#42647e]">
                        <p className="font-semibold mb-2">
                            <Trans
                                i18nKey="landingPage.demoTitle"
                                defaults="ⓘ Demo mode"
                            />
                        </p>

                        <p>
                            <Trans
                                i18nKey="landingPage.demoDescription"
                                defaults="Want to try Travel Memories? Enter the following ID to access our demo gallery."
                            />
                        </p>

                        <div className="mt-3 flex items-center justify-center gap-2">
                            <span className="font-bold break-all">
                                {DEMO_GALLERY_ID}
                            </span>

                            <button
                                type="button"
                                onClick={() =>
                                    navigator.clipboard.writeText(DEMO_GALLERY_ID)
                                }
                                className="underline hover:opacity-70"
                            >
                                <Trans
                                    i18nKey="landingPage.copyId"
                                    defaults="Copy"
                                />
                            </button>
                        </div>
                    </div>
                )}

                <TravelMemoriesAccessForm />
            </div>
        </div>
    )
}

export default LandingTravelMemories