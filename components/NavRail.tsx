import { usePathname, useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { View } from 'react-native';
import { AppText } from './AppText';
import { DestinationIcon } from './icons/DestinationIcon';
import type { DestinationIconName } from './icons/destinations';
import { colors, fills, iconSize, radii, spacing } from '../theme/tokens';
import { CURRICULUM_TOTALS } from '../services/engines/curriculum';
import { count } from '../services/engines/format';
import { HapticPressable } from './haptics/HapticPressable';

const ITEMS: Array<{ href: Href; label: string; icon: DestinationIconName }> = [
  { href: '/home', label: 'Home', icon: 'home' },
  { href: '/learn', label: 'Learn', icon: 'learn' },
  { href: '/review', label: 'Review', icon: 'review' },
  { href: '/practice', label: 'Practice', icon: 'practice' },
  { href: '/profile', label: 'Profile', icon: 'profile' },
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
        backgroundColor: colors.surface,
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
            borderRadius: radii.micro,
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
          <HapticPressable
            key={item.label}
            role="link"
            intent="nav.goto"
            target={`tab:${item.icon}`}
            aria-current={active ? 'page' : undefined}
            accessibilityRole="link"
            accessibilityLabel={item.label}
            onPress={() => router.push(item.href)}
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
            {/* The wide layout's form of the same five destinations, drawn by the
                same component the dock uses, so the two surfaces cannot drift. */}
            <DestinationIcon
              name={item.icon}
              size={iconSize.lg}
              color={active ? colors.primary : colors.outline}
              selected={active}
            />
            <AppText
              variant="body"
              weight={active ? 'semibold' : 'medium'}
              tone={active ? 'accent' : 'muted'}
            >
              {item.label}
            </AppText>
          </HapticPressable>
        );
      })}

      <View style={{ marginTop: 'auto', paddingHorizontal: 10, paddingTop: spacing.section }}>
        <AppText variant="caption" tone="tertiary">
          A1–C1 · {count(CURRICULUM_TOTALS.full)} words
        </AppText>
      </View>
    </View>
  );
}
