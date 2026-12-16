import { DM_Sans, Inter } from 'next/font/google';
import './globals.css';
import { MotionProvider } from '@/components/motion/MotionPrimitives';
import { AuthProvider } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata = {
  title: 'ExportMate AI — AI-Powered Export Operations',
  description:
    'Enterprise SaaS platform for export trade documentation, OCR & AI extraction, cross-document validation, compliance intelligence, and workflow automation.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${dmSans.variable} ${inter.variable}`}>
      <body className="bg-surface-canvas font-sans text-ink-primary antialiased">
        <MotionProvider>
          <ToastProvider>
            <AuthProvider>{children}</AuthProvider>
          </ToastProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
