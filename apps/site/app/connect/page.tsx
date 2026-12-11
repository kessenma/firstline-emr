import type { Metadata } from 'next';
import { DownloadPage } from '@/components/download/DownloadPage';

// Invite links: https://firstline.care/connect?server=<server address>.
// iOS opens these in the app when it's installed (public/.well-known/apple-app-site-association).
export const metadata: Metadata = {
  title: 'Connect the Firstline app',
  description: 'Open the Firstline app connected to your organization.',
  robots: { index: false },
};

export default function ConnectPage() {
  return <DownloadPage />;
}
