'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { SiteFooter } from '@/components/site/SiteFooter';
import { SiteNav } from '@/components/site/SiteNav';
import { DownloadView } from './DownloadView';

function WithParams() {
  const params = useSearchParams();
  return <DownloadView rawServer={params.get('server')} />;
}

/** Shared by /connect and /download. The static export reads ?server= in the browser. */
export function DownloadPage() {
  return (
    <>
      <SiteNav />
      <main>
        <Suspense fallback={<DownloadView rawServer={null} />}>
          <WithParams />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
