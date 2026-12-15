import React from 'react';
import AdminPageClient from './AdminPageClient';
import { isDemo } from '@/lib/demo/config';
import { requireAdmin } from '@/lib/dal';

export const dynamic = 'force-dynamic';

const AdminPage = async () => {
    // Admin rights from the database (lib/dal.ts): anyone else goes to the
    // home page, as proxy.ts already does for sessions without the flag.
    await requireAdmin();

    // The analytics passphrase is a secret of the real server. On a demo every
    // visitor is an admin, so it is never sent to the page there.
    const analyticsPassphrase = (await isDemo()) ? undefined : process.env.ANALYTICS_PASSPHRASE;

    return (
        <AdminPageClient analyticsPassphrase={analyticsPassphrase} />
    );
};

export default AdminPage;
