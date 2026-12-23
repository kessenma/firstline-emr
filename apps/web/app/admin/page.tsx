import React from 'react';
import AdminPageClient from './AdminPageClient';
import { isDemo } from '@/lib/demo/config';
import { requireAdmin } from '@/lib/dal';
import { testingDashboardSection } from '@/lib/testAccounts/dashboardSection';
import { testAccountsOn } from '@/lib/testAccounts/switch';

export const dynamic = 'force-dynamic';

const AdminPage = async (props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) => {
    // Admin rights from the database (lib/dal.ts): anyone else goes to the
    // home page, as proxy.ts already does for sessions without the flag.
    const admin = await requireAdmin();

    // The analytics passphrase is a secret of the real server. On a demo every
    // visitor is an admin, so it is never sent to the page there.
    const analyticsPassphrase = (await isDemo()) ? undefined : process.env.ANALYTICS_PASSPHRASE;

    // Only where test accounts are switched on: the Testing section, rendered here on the
    // server (lib/testAccounts/dashboardSection.tsx). Off, nothing is asked and nothing is sent.
    if (testAccountsOn()) {
        // `props` is read only here, so the page still renders when called without any.
        const testing = await testingDashboardSection(admin.userId, (await props?.searchParams) ?? {});
        if (testing) {
            return <AdminPageClient analyticsPassphrase={analyticsPassphrase} serverSections={[testing]} />;
        }
    }

    return (
        <AdminPageClient analyticsPassphrase={analyticsPassphrase} />
    );
};

export default AdminPage;
