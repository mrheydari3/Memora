import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { pushOnce } from '../../services/navigation';
import { PageHeader, Surface } from '../../components/v3';
import { AppText, Screen } from '../../components';
import { getLesson, wordsByIds } from '../../services/engines/curriculum';
import { colors, iconSize } from '../../theme/tokens';
import { MaterialIcons } from '../../components/Icon';

/** One lesson's words; `/lesson/l-a1-01` is a supported deep link. */
export default function LessonScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const lesson = getLesson(params.id ?? '');
  const words = lesson ? wordsByIds(lesson.wordIds) : [];

  if (!lesson) {
    return (
      <Screen scroll gutter header={<PageHeader title="Lesson" back />}>
        <Surface tone="pane" radius="card" padding="md">
          <AppText variant="body" weight="semibold">
            That lesson does not exist
          </AppText>
          <AppText variant="bodySm" tone="muted" style={{ marginTop: 4 }}>
            Open Learn and pick a level to see its lessons.
          </AppText>
        </Surface>
      </Screen>
    );
  }

  return (
    <Screen
      scroll
      gutter
      header={<PageHeader title={`${lesson.level} · ${lesson.name}`} back />}
    >
      <Surface tone="scene" radius="card">
        <AppText variant="caption" tone="muted">
          {`Words ${lesson.range} · ${words.length} in this lesson`}
        </AppText>
        <AppText variant="bodySm" tone="muted" style={{ marginTop: 6 }}>
          Read the words now; the lesson session arrives with the new session
          screen.
        </AppText>
      </Surface>

      <View style={{ gap: 8, marginTop: 14 }}>
        {words.map((word, index) => (
          <Pressable
            key={word.id}
            accessibilityRole="button"
            accessibilityLabel={`${word.en}, ${word.fa}`}
            onPress={() => pushOnce(router, `/word/${word.id}`)}
          >
            <Surface tone="pane" radius="card" padding="md">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <AppText variant="caption" tone="tertiary" style={{ width: 22 }}>
                  {index + 1}
                </AppText>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="body" weight="semibold">
                    {word.en}
                  </AppText>
                  <AppText variant="bodySm" tone="muted" style={{ marginTop: 2 }}>
                    {word.fa}
                  </AppText>
                </View>
                <MaterialIcons
                  name="chevron-right"
                  size={iconSize.sm}
                  color={colors.outline}
                />
              </View>
            </Surface>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
