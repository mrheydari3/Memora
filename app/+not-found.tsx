import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyPanel, V4Screen } from '../components/v4';
import { space } from '../theme/tokens';

/**
 * +not-found — the app's own 404 (plan §1.4 C6, §3.1).
 *
 * Expo Router's development fallback prints a raw sitemap instead of a designed
 * page. This one is built from the v4 set: the same screen, the same empty
 * panel, the same two weights of action. The copy says what happened, not that
 * the page "moved on", and it never mentions decks — this app has had no decks
 * since 4.0. Nothing is lost here, so the page offers the two doors a lost
 * learner needs: Today and the dictionary.
 */
export default function NotFoundScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <V4Screen title="Not found">
      <View
        testID="not-found"
        style={{
          flex: 1,
          justifyContent: 'center',
          paddingTop: space['4xl'],
          paddingBottom: space['4xl'] + insets.bottom,
        }}
      >
        <EmptyPanel
          icon="map-trifold"
          title="We can't find that page"
          body="Your progress is unchanged. Every word, review and saved mark is still on this device."
        />
        <View style={{ gap: space.md, marginTop: space['4xl'], alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: 320 }}>
            <Button label="Go to Today" onPress={() => router.replace('/home')} />
          </View>
          <View style={{ width: '100%', maxWidth: 320 }}>
            <Button
              label="Search words"
              variant="secondary"
              onPress={() => router.replace('/dictionary')}
            />
          </View>
        </View>
      </View>
    </V4Screen>
  );
}
