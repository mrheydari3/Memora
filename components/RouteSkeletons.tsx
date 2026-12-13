/**
 * RouteSkeletons — the loading state of the eight routes that used to print a
 * sentence (plan §1.4 C7: Level, Unit, Lesson, Review, Saved, Achievements,
 * Profile and Practice).
 *
 * The rule these follow: a skeleton draws the box that is about to arrive, so
 * the page does not move when the data lands. The first box of each skeleton is
 * the route's real hero pane with the same height (the measured value is kept in
 * `HERO_BOX` and guarded by `tests/e2e/phase1b-skeletons.spec.ts`, allow ± 4 px).
 * The sentence the route used to print becomes the `SkeletonGroup` label, so a
 * screen reader still hears "Reading level" while the box is empty.
 */
import { View, useWindowDimensions, type DimensionValue } from 'react-native';
import { Pane, SkeletonBlock, SkeletonGroup, V4Screen } from './v4';
import { heights, radii, space } from '../theme/tokens';

type RouteSkeletonName =
  | 'level'
  | 'unit'
  | 'lesson'
  | 'review'
  | 'saved'
  | 'achievements'
  | 'profile'
  | 'practice';

/**
 * The height of each route's first loaded box at a 390 px and a 320 px viewport,
 * measured on the seeded fixture. A skeleton shorter or taller than this moves
 * the page when the content arrives, which is the defect this map prevents.
 */
export const HERO_BOX: Record<RouteSkeletonName, { wide: number; narrow: number }> = {
  level: { wide: 296, narrow: 330 },
  unit: { wide: 162, narrow: 197 },
  lesson: { wide: 339, narrow: 359 },
  review: { wide: 174, narrow: 174 },
  saved: { wide: 20, narrow: 20 },
  achievements: { wide: 308, narrow: 308 },
  profile: { wide: 236, narrow: 265 },
  // 5.0.10: Practice has no hero. Its first box is the scope chip row, so the
  // skeleton reserves the chip row's height and the page does not move.
  practice: { wide: 44, narrow: 94 },
};

/** The reserved height of a route's first box at the current width. */
export function useRouteHeroBox(name: RouteSkeletonName): number {
  const { width } = useWindowDimensions();
  const box = HERO_BOX[name];
  return width < 360 ? box.narrow : box.wide;
}

/** A text line of the current step, so a wrapped paragraph reads as one block. */
function Line({
  width = '100%',
  height = 12,
}: {
  width?: DimensionValue;
  height?: number;
}) {
  return <SkeletonBlock width={width} height={height} radius={radii.sm} />;
}

function Row({ children, height = heights.rowCompact }: { children: React.ReactNode; height?: number }) {
  return (
    <View style={{ minHeight: height, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      {children}
    </View>
  );
}

/** The hero shell every route skeleton shares: the real pane, at the real box. */
function HeroBox({ name, gap, children }: { name: RouteSkeletonName; gap: number; children: React.ReactNode }) {
  return (
    <Pane tone="scene" testID="route-hero" style={{ minHeight: useRouteHeroBox(name), gap }}>
      {children}
    </Pane>
  );
}

export function LevelSkeleton() {
  return (
    <V4Screen title="Level" back>
      <View style={{ paddingTop: space.xs }}>
        <SkeletonGroup label="Reading level" gap={space['2xl']}>
          <HeroBox name="level" gap={space.md}>
            <Row>
              <Line width={62} height={28} />
              <View style={{ flex: 1 }} />
              <Line width={74} height={22} />
            </Row>
            <Line height={22} />
            <Line width="72%" height={22} />
            <Row height={space['6xl']}>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="52%" height={24} />
                <Line width="74%" height={9} />
              </View>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="52%" height={24} />
                <Line width="74%" height={9} />
              </View>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="52%" height={24} />
                <Line width="74%" height={9} />
              </View>
            </Row>
            <Line height={6} />
          </HeroBox>
        </SkeletonGroup>
      </View>
    </V4Screen>
  );
}

export function UnitSkeleton() {
  return (
    <V4Screen title="Unit" back>
      <View style={{ paddingTop: space.xs }}>
        <SkeletonGroup label="Reading unit" gap={space['2xl']}>
          <HeroBox name="unit" gap={space.sm + space['2xs']}>
            <Row>
              <Line width={72} height={10} />
              <View style={{ flex: 1 }} />
              <Line width={62} height={28} />
            </Row>
            <Line width="76%" height={32} />
          </HeroBox>
        </SkeletonGroup>
      </View>
    </V4Screen>
  );
}

export function LessonSkeleton() {
  return (
    <V4Screen title="Lesson" back>
      <View style={{ paddingTop: space.xs }}>
        <SkeletonGroup label="Reading lesson" gap={space['2xl']}>
          <HeroBox name="lesson" gap={space.sm}>
            <Row>
              <Line width={118} height={10} />
              <View style={{ flex: 1 }} />
              <Line width={62} height={28} />
            </Row>
            <Line width="68%" height={32} />
            <Line height={20} />
            <Line width="86%" height={20} />
            <Row height={space['3xl']}>
              <Line width={82} height={22} />
              <Line width={62} height={22} />
              <Line width={58} height={22} />
            </Row>
          </HeroBox>
        </SkeletonGroup>
      </View>
    </V4Screen>
  );
}

export function ReviewSkeleton() {
  return (
    <V4Screen title="Words to review" back>
      <View style={{ paddingTop: space.xs }}>
        <SkeletonGroup label="Reading your review queue" gap={space['2xl']}>
          {/* Queue, one action, the record: the page no longer draws a figure,
              a meter and a meta line, so the box reserves 154/174, not 238/260. */}
          <HeroBox name="review" gap={space.sm}>
            <Line width={96} height={10} />
            <Line height={52} />
            <Line width="72%" height={18} />
          </HeroBox>
        </SkeletonGroup>
      </View>
    </V4Screen>
  );
}

export function SavedSkeleton() {
  return (
    <V4Screen title="Saved words" back maxWidth={760}>
      <View style={{ paddingTop: space.xs }}>
        <SkeletonGroup label="Reading your saved words" gap={space.md}>
          <View testID="route-hero" style={{ minHeight: HERO_BOX.saved.wide }}>
            <Line width="48%" height={20} />
          </View>
          <View style={{ gap: space['2xs'] }}>
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <Row key={row} height={heights.rowCompact}>
                <View style={{ flex: 1, gap: space.xs }}>
                  <Line width={row % 3 === 0 ? '46%' : '34%'} height={15} />
                  <Line width={row % 2 === 0 ? '26%' : '32%'} height={11} />
                </View>
                <Line width={16} height={16} />
              </Row>
            ))}
          </View>
        </SkeletonGroup>
      </View>
    </V4Screen>
  );
}

export function AchievementsSkeleton() {
  return (
    <V4Screen title="Achievements" back maxWidth={760}>
      <View style={{ paddingTop: space.xs }}>
        <SkeletonGroup label="Reading your milestones" gap={space['2xl']}>
          <HeroBox name="achievements" gap={space.sm}>
            <Line width={110} height={10} />
            <Line width="62%" height={32} />
            <Row height={space['6xl']}>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="58%" height={24} />
                <Line width="80%" height={9} />
              </View>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="58%" height={24} />
                <Line width="80%" height={9} />
              </View>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="58%" height={24} />
                <Line width="80%" height={9} />
              </View>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="58%" height={24} />
                <Line width="80%" height={9} />
              </View>
            </Row>
            <Line height={6} />
            <Line width="92%" height={17} />
          </HeroBox>
        </SkeletonGroup>
      </View>
    </V4Screen>
  );
}

export function ProfileSkeleton() {
  return (
    <V4Screen title="You" tabClearance>
      <View style={{ paddingTop: space.xs }}>
        <SkeletonGroup label="Reading your profile" gap={space['2xl']}>
          <HeroBox name="profile" gap={space.md}>
            <Row>
              <Line width={62} height={28} />
              <Line width={104} height={24} />
              <View style={{ flex: 1 }} />
              <Line width={86} height={12} />
            </Row>
            <View style={{ gap: space['2xs'] }}>
              <Line width="68%" height={24} />
              <Line width="46%" height={20} />
            </View>
            <Row height={space['2xl'] + space.md}>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="52%" height={24} />
                <Line width="74%" height={9} />
              </View>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="52%" height={24} />
                <Line width="74%" height={9} />
              </View>
              <View style={{ flex: 1, gap: space['2xs'] }}>
                <Line width="52%" height={24} />
                <Line width="74%" height={9} />
              </View>
            </Row>
          </HeroBox>
        </SkeletonGroup>
      </View>
    </V4Screen>
  );
}

export function PracticeSkeleton() {
  return (
    <V4Screen title="Practice" tabClearance>
      <View style={{ paddingTop: 8 }}>
        <SkeletonGroup label="Reading your practice history" gap={space.sm}>
          {/*
           * The scope chips are the first box of the loaded page (5.0.10). It is
           * a bare row, not a pane, so the reserved box is a bare row too: the
           * chip height, and the second line the chips take at 320 px.
           */}
          <View
            testID="route-hero"
            style={{ minHeight: useRouteHeroBox('practice'), flexDirection: 'row', gap: space.sm }}
          >
            <Line width={52} height={32} />
            <Line width={36} height={32} />
            <Line width={36} height={32} />
            <Line width={36} height={32} />
          </View>
        </SkeletonGroup>
      </View>
    </V4Screen>
  );
}

export const ROUTE_SKELETONS: Record<RouteSkeletonName, () => React.JSX.Element> = {
  level: LevelSkeleton,
  unit: UnitSkeleton,
  lesson: LessonSkeleton,
  review: ReviewSkeleton,
  saved: SavedSkeleton,
  achievements: AchievementsSkeleton,
  profile: ProfileSkeleton,
  practice: PracticeSkeleton,
};
