"use client"


import {User} from "lucide-react";
import { Heading } from "@/components/ui/text";

export function Header() {
    return (
        // W11: below sm the fixed header sits over the first 64 px; leave room for it.
        <div className="items-center pt-20 pb-4 sm:py-4 px-6">
            <div className="flex items-center justify-center gap-2">
                <User className={'w-12 h-12 mr-2 text-center text-primary'} aria-hidden/>
                <Heading level={1}>My Profile</Heading>
            </div>

        </div>
    )
}
