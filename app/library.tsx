import { Redirect } from 'expo-router';

/** Keep old /library deep links working after the shelf moved into Home. */
export default function LegacyLibraryRedirect() {
  return <Redirect href="/home" />;
}
