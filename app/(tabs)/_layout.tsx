import { Tabs } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';
import { MaterialIcons } from '../../components/Icon';
import { LiquidTabBar } from '../../components/LiquidTabBar';
import { NavRail } from '../../components/NavRail';
import { iconSize } from '../../theme/tokens';

type TabIconName = React.ComponentProps<typeof MaterialIcons>['name'];

type TabDefinition = {
  name: string;
  title: string;
  icon: TabIconName;
};

/**
 * The approved five-destination shell: Home, Learn, Review, Practice, Profile.
 *
 * Settings is a route (`/settings`), not a destination: it is reached from the
 * Profile hub, so configuration stops competing with learning for a tab. The
 * old `/library` path stays a standalone redirect to Home (app/library.tsx) so
 * existing deep links keep working.
 */
const TABS: TabDefinition[] = [
  { name: 'home', title: 'Home', icon: 'home' },
  { name: 'learn', title: 'Learn', icon: 'school' },
  { name: 'review', title: 'Review', icon: 'rate-review' },
  { name: 'practice', title: 'Practice', icon: 'fitness-center' },
  { name: 'profile', title: 'Profile', icon: 'person' },
];

/**
 * Root tabs. A floating dock on phones and tablets; at 900px the same five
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
                tabBarIcon: ({ color }) => (
                  <MaterialIcons
                    name={tab.icon}
                    size={iconSize.lg}
                    color={typeof color === 'string' ? color : undefined}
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
