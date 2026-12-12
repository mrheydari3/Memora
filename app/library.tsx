import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { RedirectSkeleton } from '../components/RedirectSkeleton';

/**
 * Keep old `/library` deep links working after the shelf moved into Home, and
 * keep a one-line skeleton under them while the router resolves (C11).
 */
export default function LegacyLibraryRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/home');
  }, [router]);

  return <RedirectSkeleton label="Opening Today" />;
}
