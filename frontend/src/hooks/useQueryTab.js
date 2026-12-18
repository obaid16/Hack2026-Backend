'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * Synchronize a tab state value with a URL query parameter without full-page reloads.
 * Supports direct URL entry, safe fallback for missing/invalid values, and browser Back/Forward.
 */
export function useQueryTab(validTabs = [], defaultTab = '', paramName = 'tab') {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const validKey = Array.isArray(validTabs) ? validTabs.join('|') : '';
  const validList = useMemo(
    () => (validKey ? validKey.split('|').filter(Boolean) : []),
    [validKey]
  );

  const fallbackTab = validList.includes(defaultTab) ? defaultTab : validList[0] || defaultTab;

  const resolveTab = useCallback(
    (candidate) => {
      if (candidate && validList.includes(candidate)) {
        return candidate;
      }
      return fallbackTab;
    },
    [validList, fallbackTab]
  );

  const urlTab = searchParams?.get(paramName) || '';
  const [tab, setTab] = useState(() => resolveTab(urlTab));

  useEffect(() => {
    setTab((prev) => {
      const next = resolveTab(urlTab);
      return prev === next ? prev : next;
    });
  }, [urlTab, resolveTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const nextFromUrl = resolveTab(params.get(paramName) || '');
      setTab((prev) => (prev === nextFromUrl ? prev : nextFromUrl));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [paramName, resolveTab]);

  const selectTab = useCallback(
    (nextTab) => {
      if (!validList.includes(nextTab)) return;
      setTab((prev) => (prev === nextTab ? prev : nextTab));
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get(paramName) === nextTab) return;
        params.set(paramName, nextTab);
        const query = params.toString();
        const targetPath = window.location.pathname || pathname || '/';
        const nextUrl = query ? `${targetPath}?${query}` : targetPath;
        window.history.pushState(null, '', nextUrl);
      }
    },
    [validList, paramName, pathname]
  );

  return [tab, selectTab];
}

/**
 * Keyboard handler for WAI-ARIA tablist navigation (ArrowLeft, ArrowRight, Home, End).
 */
export function handleTabListKeyDown(event, tabIds = [], currentTab = '', onSelect = null, idPrefix = 'tab') {
  if (!Array.isArray(tabIds) || tabIds.length === 0 || !onSelect) return;
  const currentIdx = Math.max(0, tabIds.indexOf(currentTab));
  let nextIdx = null;

  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    nextIdx = (currentIdx + 1) % tabIds.length;
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    nextIdx = (currentIdx - 1 + tabIds.length) % tabIds.length;
  } else if (event.key === 'Home') {
    nextIdx = 0;
  } else if (event.key === 'End') {
    nextIdx = tabIds.length - 1;
  }

  if (nextIdx === null) return;
  event.preventDefault();
  const nextId = tabIds[nextIdx];
  onSelect(nextId);
  if (typeof document !== 'undefined') {
    const targetBtn = document.getElementById(`${idPrefix}-${nextId}`);
    targetBtn?.focus();
  }
}
