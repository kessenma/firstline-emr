'use client';

import React from 'react';
import { useSession } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import { Mail } from "lucide-react";
import { BRAND_NAME } from "@firstline/shared/constants";
import { useOrg } from "@/components/org/OrgProvider";
import { PatientFooter } from "@/components/org/PatientFooter";
import { isPatientRoute } from "@/components/org/patientRoutes";

interface FooterProps {
    className?: string;
}


const Footer: React.FC<FooterProps> = ({ className }) => {
    const { data: session } = useSession();
    const pathname = usePathname();
    const org = useOrg();

    if (isPatientRoute(pathname)) return <PatientFooter className={className} />;

    return (
        <footer className={className}>
            <div className="px-4 mx-auto sm:px-6">
                <div className={`flex justify-center ${session ? '':'py-4 md:py-8 flex-col md:justify-between'}`}>
                    <a href="https://firstline.care" className={`text-muted-foreground text-center ${session ? 'px-8 text-sm' : ''}`}>About {BRAND_NAME}</a>
                    {org.contactEmail && (
                        <span className={`${session ? 'px-8' : 'flex justify-center'}`}>
                            <Mail className="w-4 h-4 text-muted-foreground"/>
                            <a href={`mailto:${org.contactEmail}`}
                               className="text-sm text-center text-muted-foreground">{org.contactEmail}</a>
                        </span>
                    )}
                </div>
            </div>
        </footer>
    );
};

export default Footer;
