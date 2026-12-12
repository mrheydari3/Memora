import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { RedirectSkeleton } from '../components/RedirectSkeleton';

/**
 * `/` — the launch URL. The redirect runs from an effect so the one-line
 * skeleton is on screen for the duration instead of an empty canvas (C11).
 */
export default function Index() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/home');
  }, [router]);

  return <RedirectSkeleton label="Opening Today" />;
}
