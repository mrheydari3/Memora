import { usePathname, useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { Pressable, View } from 'react-native';
import { MaterialIcons } from './Icon';
import { AppText } from './AppText';
import { colors, fills, iconSize, radii, rims, spacing } from '../theme/tokens';
import { HapticsEngine } from '../services/haptics';

type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

const ITEMS: Array<{ href: Href; label: string; icon: IconName }> = [
  { href: '/home', label: 'Home', icon: 'home' },
  { href: '/learn', label: 'Learn', icon: 'school' },
  { href: '/review', label: 'Review', icon: 'rate-review' },
  { href: '/practice', label: 'Practice', icon: 'fitness-center' },
  { href: '/profile', label: 'Profile', icon: 'person' },
];

/**
 * The desktop rail, shown at 900px and above.
 *
 * It carries the same five destinations in the same order as the dock, so a
 * learner who rotates a tablet or widens a window keeps the navigation they
 * just learned. The wordmark lives here on wide layouts and is hidden from the
 * app bar, matching the approved prototype instead of repeating it twice.
 */
export function NavRail() {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <View
      role="navigation"
      aria-label="Primary"
      style={{
        width: 248,
        paddingHorizontal: 10,
        paddingVertical: 14,
        gap: 4,
        borderRightWidth: 1,
        borderRightColor: rims.soft,
        backgroundColor: colors.background,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 10,
          paddingBottom: 18,
        }}
      >
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 9,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: fills.control,
          }}
        >
          <AppText variant="headline" weight="semibold" tone="accent">
            M
          </AppText>
        </View>
        <AppText variant="headline" weight="semibold">
          Memora
        </AppText>
      </View>

      {ITEMS.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Pressable
            key={item.label}
            role="link"
            aria-current={active ? 'page' : undefined}
            accessibilityRole="link"
            accessibilityLabel={item.label}
            onPress={() => {
              HapticsEngine.selection();
              router.push(item.href);
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 48,
              paddingHorizontal: 12,
              borderRadius: radii.control,
              backgroundColor: active ? fills.control : pressed ? fills.inset : 'transparent',
            })}
          >
            <MaterialIcons
              name={item.icon}
              size={iconSize.lg}
              color={active ? colors.primary : colors.outline}
            />
            <AppText
              variant="body"
              weight={active ? 'semibold' : 'medium'}
              tone={active ? 'accent' : 'muted'}
            >
              {item.label}
            </AppText>
          </Pressable>
        );
      })}

      <View style={{ marginTop: 'auto', paddingHorizontal: 10, paddingTop: spacing.section }}>
        <AppText variant="caption" tone="tertiary">
          A1–C1 · 6,080 words
        </AppText>
      </View>
    </View>
  );
}
