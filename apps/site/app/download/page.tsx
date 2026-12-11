import type { Metadata } from 'next';
import { DownloadPage } from '@/components/download/DownloadPage';

export const metadata: Metadata = {
  title: 'Get the Firstline app',
  description: 'The Firstline app for iPhone and Android.',
};

export default function DownloadRoute() {
  return <DownloadPage />;
}
