'use client';

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '@/lib/auth-context';

// Some extensions mark form controls before React compares the server HTML.
// Limit cleanup to development hydration, leaving later extension activity alone.
function guardHydration() {
  if (process.env.NODE_ENV !== 'development' || typeof document === 'undefined') return;
  const marker = 'fdprocessedid';
  const clean = () => {
    document.querySelectorAll(':is(button,input,select,textarea)[fdprocessedid]')
      .forEach(control => control.removeAttribute(marker));
  };
  clean();
  const observer = new MutationObserver(records => {
    if (records.some(record => record.type === 'childList' ||
      (record.target as Element).hasAttribute(marker))) clean();
  });
  observer.observe(document, { subtree: true, childList: true, attributeFilter: [marker] });
  const timeout = window.setTimeout(() => observer.disconnect(), 5000);
  return () => {
    window.clearTimeout(timeout);
    observer.disconnect();
  };
}

const finishHydration = guardHydration();

export function Providers({ children }: { children: React.ReactNode }) {
  React.useEffect(() => { finishHydration?.(); }, []);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
