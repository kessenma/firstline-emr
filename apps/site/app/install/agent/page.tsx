import type { Metadata } from 'next';
import { AgentPageView } from '@/components/install/AgentPageView';
import { SiteFooter } from '@/components/site/SiteFooter';
import { SiteNav } from '@/components/site/SiteNav';

export const metadata: Metadata = {
  title: 'Set up Firstline with an AI agent',
  description:
    'Short prompts for the AI agent you already use: check a Firstline server, turn on offline sync, or update it, through the Coolify CLI.',
};

export default function InstallAgentPage() {
  return (
    <>
      <SiteNav />
      <main>
        <AgentPageView />
      </main>
      <SiteFooter />
    </>
  );
}
