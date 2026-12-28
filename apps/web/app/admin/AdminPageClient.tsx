'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AdminDashboardView, { type ServerSection } from '@/components/adminDashboard/AdminDashboardView';
import StackedLoader from '@/components/ui/StackedLoader';

interface AdminPageClientProps {
    analyticsPassphrase?: string;
    /** Sections the server rendered for this page; most servers send none. */
    serverSections?: ServerSection[];
}

const AdminPageClient = ({ analyticsPassphrase, serverSections }: AdminPageClientProps) => {
    const [isLoading, setIsLoading] = useState(true);
    const router = useRouter();
    const { data: session, status } = useSession();
    const isAdmin = status === 'authenticated' && !!session?.user?.isAdmin;

    useEffect(() => {
        // Simulate a loading delay
        const timer = setTimeout(() => setIsLoading(false), 500);
        return () => clearTimeout(timer);
    }, []);

    // Only admins get the dashboard; anyone else goes home.
    useEffect(() => {
        if (status !== 'loading' && !isAdmin) router.replace('/');
    }, [status, isAdmin, router]);

    if (!isAdmin) {
        return (
            <div className="bg-background min-h-screen flex flex-col items-center justify-center">
                <StackedLoader />
            </div>
        );
    }

    return (
        <div className="bg-background min-h-screen">
            {/* Loader */}
            <div
                className={`
                    fixed inset-0 flex flex-col items-center justify-center
                    transition-opacity duration-1000 ease-in-out
                    ${isLoading ? 'opacity-100 z-50' : 'opacity-0 z-0 pointer-events-none'}
                `}
            >
                <StackedLoader />
            </div>

            {/* Main Content */}
            <div
                className={`
                    transition-opacity duration-1000 ease-in-out
                    ${isLoading ? 'opacity-0' : 'opacity-100'}
                `}
            >
                <div className="mt-12">
                    <AdminDashboardView analyticsPassphrase={analyticsPassphrase} serverSections={serverSections} />
                </div>
            </div>
        </div>
    );
};

export default AdminPageClient;
