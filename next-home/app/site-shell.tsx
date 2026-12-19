"use client";

import dynamic from 'next/dynamic';
import { Header } from '../../frontend/src/components/layout/Header';
import { Footer } from '../../frontend/src/components/layout/Footer';
import { Analytics } from '../../frontend/src/components/shared/Analytics';
import { HashAnchorManager } from '../../frontend/src/components/shared/hash-anchor-manager';
import { transformHeader, type StrapiHeader } from '../../frontend/src/hooks/useHeaderData';
import { transformFooter, type StrapiFooter } from '../../frontend/src/hooks/useFooterData';
import { SiteCopyContext, type SiteCopy } from '../../frontend/src/hooks/useSiteCopy';
import type { SiteConfig } from '../lib/cms';
import type { ReactNode } from 'react';

const ChatbotWidget = dynamic(() => import('../../frontend/src/components/shared/ChatbotWidget').then((m) => m.ChatbotWidget), { ssr: false });

export function SiteShell({ children, header, footer, preview, copy }: { copy?: Partial<SiteCopy> & Pick<SiteConfig, 'googleTagId' | 'googleAnalyticsId'>; children: ReactNode; header: StrapiHeader; footer: StrapiFooter; preview: boolean }) {
  return (
    <SiteCopyContext.Provider value={copy}><div className="min-h-screen flex flex-col">
      <HashAnchorManager />
      <Header initialData={transformHeader(header)} />
      <main className="flex-1">{children}</main>
      <Footer initialData={transformFooter(footer)} />
      {!preview && <Analytics initialTagId={copy?.googleTagId ?? copy?.googleAnalyticsId ?? null} />}
      {!preview && <ChatbotWidget />}
    </div></SiteCopyContext.Provider>
  );
}
