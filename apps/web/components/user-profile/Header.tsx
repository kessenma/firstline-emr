"use client"


import {User} from "lucide-react";
import { Heading } from "@/components/ui/text";

export function Header() {
    return (
        <div className="items-center py-4 px-6">
            <div className="flex items-center justify-center gap-2">
                <User className={'w-12 h-12 mr-2 text-center text-primary'} aria-hidden/>
                <Heading level={1}>My Profile</Heading>
            </div>

        </div>
    )
}
