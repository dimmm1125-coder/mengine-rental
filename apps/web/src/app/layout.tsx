import type { Metadata } from 'next';
import { AuthProvider } from '@/components/auth-provider';
import { QftRoomDetailProvider } from '@/components/qft/qft-room-detail-provider';
import { WorkspaceTabsProvider } from '@/components/workspace-tabs-provider';
import './globals.css';

export const metadata: Metadata = {
  title: 'Mengine 租住 · 智慧公寓经营工作台',
  description: '梦擎多业态智慧公寓经营与账务管理平台',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <AuthProvider>
          <QftRoomDetailProvider>
            <WorkspaceTabsProvider>{children}</WorkspaceTabsProvider>
          </QftRoomDetailProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
