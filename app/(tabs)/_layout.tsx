import { Tabs } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { LiquidTabBar } from '../../components/LiquidTabBar';
import { NavRail } from '../../components/NavRail';
import { DestinationIcon } from '../../components/icons/DestinationIcon';
import type { DestinationIconName } from '../../components/icons/destinations';
import { colors } from '../../theme/tokens';

type TabDefinition = {
  name: string;
  title: string;
  icon: DestinationIconName;
};

/**
 * The four destinations: Today, Learn, Practice, You.
 *
 * 4.4 cut the old five-destination shell down to the places a learner actually
 * goes. Review was not a place: Today's hero already prints the review count and
 * starts it with the same action, so the Review tab showed the same number twice
 * and offered the same button twice. `/review` is still a route ("Words to
 * review"), reached from Today's quiet row and by deep link, so nothing is lost.
 *
 * Settings is a route (`/settings`), reached from You. `/library` stays a
 * standalone redirect to Today (app/library.tsx), so old deep links keep working.
 */
const TABS: TabDefinition[] = [
  { name: 'home', title: 'Today', icon: 'home' },
  { name: 'learn', title: 'Learn', icon: 'learn' },
  { name: 'practice', title: 'Practice', icon: 'practice' },
  { name: 'profile', title: 'You', icon: 'profile' },
];

/**
 * Root tabs. A floating dock on phones and tablets; at 900px the same four
 * destinations move into a leading rail, as the approved prototype does.
 */
export default function TabLayout() {
  const { width } = useWindowDimensions();
  const rail = width >= 900;

  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      {rail ? <NavRail /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Tabs
          tabBar={rail ? () => null : (props) => <LiquidTabBar {...props} />}
          screenOptions={{
            headerShown: false,
            animation: 'fade',
          }}
        >
          {TABS.map((tab) => (
            <Tabs.Screen
              key={tab.name}
              name={tab.name}
              options={{
                title: tab.title,
                tabBarAccessibilityLabel: tab.title,
                tabBarIcon: ({ focused, color, size }) => (
                  // One static Phosphor duotone drawing per destination, from the
                  // app's one icon pack. The dock's pill and its 44px target are
                  // unchanged; the size is the dock's `iconSize.nav` step, which
                  // the bar passes in, and the navigator may hand back a null
                  // tint, so the muted token is the fallback rather than no
                  // colour. `focused` only changes the glyph's second tone —
                  // never its size.
                  <DestinationIcon
                    name={tab.icon}
                    color={typeof color === 'string' ? color : colors.onSurfaceVariant}
                    size={size}
                    selected={focused}
                  />
                ),
              }}
            />
          ))}
        </Tabs>
      </View>
    </View>
  );
}
