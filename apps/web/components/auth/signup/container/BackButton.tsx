import React from 'react';
import { IconButton } from "@/components/ui/button";
import { UndoDot } from "lucide-react";
import { useSignupContext } from "@/components/auth/signup/container/SignupContext";

const BackButton = () => {
    const { handleBack, currentStep } = useSignupContext();

    return (
        <IconButton label="Back" icon={<UndoDot className="h-5 w-5" />} size="icon"
            onClick={handleBack}
            className="group"
            intent="outline" />
    );
};

export default BackButton;