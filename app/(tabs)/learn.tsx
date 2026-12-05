import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { pushOnce } from '../../services/navigation';
import { PageHeader, SectionHeading, Surface } from '../../components/v3';
import { AppText, Screen } from '../../components';
import { HeaderIcon } from '../../components/v3';
import { CURRICULUM_TOTALS, LEVELS } from '../../services/engines/curriculum';
import { colors, fills, iconSize, radii } from '../../theme/tokens';
import { v3 } from '../../theme/v3';
import { MaterialIcons } from '../../components/Icon';

/** Learn — the CEFR path, level by level, with every level open. */
export default function LearnScreen() {
  const router = useRouter();

  return (
    <Screen
      scroll
      gutter
      tabClearance
      header={
        <PageHeader
          title="Learn"
          actions={
            <HeaderIcon
              icon="search"
              label="Open dictionary"
              onPress={() => pushOnce(router, '/dictionary')}
            />
          }
        />
      }
    >
      <Surface tone="scene" radius="card">
        <AppText variant="caption" tone="muted">
          {`A1–C1 · ${CURRICULUM_TOTALS.full.toLocaleString('en-US')} words`}
        </AppText>
        <AppText variant="headline" weight="semibold" style={{ marginTop: 4 }}>
          Your path
        </AppText>
        <AppText variant="bodySm" tone="muted" style={{ marginTop: 4 }}>
          Lessons run in order because the bundled word lists carry no verified
          topic labels. Every level is open; nothing is locked.
        </AppText>
      </Surface>

      <View style={{ marginTop: v3.spacing.page }}>
        <SectionHeading label="Levels" hint={`${LEVELS.length} levels`} />
        <View style={{ gap: 10, marginTop: 10 }}>
          {LEVELS.map((level) => (
            <Pressable
              key={level.code}
              accessibilityRole="button"
              accessibilityLabel={`${level.code} ${level.name}, ${level.words.length} words`}
              onPress={() => pushOnce(router, `/level/${level.code}`)}
            >
              <Surface tone="pane" radius="card" padding="md">
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: radii.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: fills.control,
                    }}
                  >
                    <AppText variant="headline" weight="semibold" tone="accent">
                      {level.code}
                    </AppText>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="body" weight="semibold">
                      {level.name}
                    </AppText>
                    <AppText variant="caption" tone="muted" numberOfLines={1}>
                      {`${level.lessons.length} lessons · ${level.words.length.toLocaleString('en-US')} words`}
                    </AppText>
                  </View>
                  <MaterialIcons
                    name="chevron-right"
                    size={iconSize.md}
                    color={colors.outline}
                  />
                </View>
              </Surface>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={{ marginTop: v3.spacing.page }}>
        <SectionHeading label="Dictionary" hint="Search any word" />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search the dictionary"
          onPress={() => pushOnce(router, '/dictionary')}
          style={{ marginTop: 10 }}
        >
          <Surface tone="pane" radius="card" padding="md">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <MaterialIcons name="search" size={iconSize.md} color={colors.outline} />
              <AppText variant="body" tone="muted" style={{ flex: 1 }}>
                Search English or Persian
              </AppText>
            </View>
          </Surface>
        </Pressable>
      </View>

    </Screen>
  );
}
