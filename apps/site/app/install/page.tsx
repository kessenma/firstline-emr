import type { Metadata } from 'next';
import { InstallPageView } from '@/components/install/InstallPageView';
import { SiteFooter } from '@/components/site/SiteFooter';
import { SiteNav } from '@/components/site/SiteNav';

export const metadata: Metadata = {
  title: 'Run Firstline on your own server',
  description:
    'One command installs Firstline on a server with Coolify, or on a fresh Ubuntu server. See what it asks and every setting it fills in.',
};

export default function InstallPage() {
  return (
    <>
      <SiteNav />
      <main>
        <InstallPageView />
      </main>
      <SiteFooter />
    </>
  );
}
