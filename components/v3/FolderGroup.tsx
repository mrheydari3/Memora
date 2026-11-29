import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, View } from 'react-native';
import { MaterialIcons } from '../Icon';
import { AppText } from '../AppText';
import { HintPressable } from '../HintPressable';
import { colors, iconSize, motion } from '../../theme/tokens';
import { prefersReducedMotion, timingTo } from '../../motion';
import { FolderGlyph } from './FolderGlyph';
import { ShelfStatusPill } from './ShelfStatusPill';

type FolderGroupProps = {
  name: string;
  /** The folder's own glyph; the neutral folder until one is chosen. */
  icon?: string;
  /** The folder's own colour, washed into the header glyph. */
  color?: string;
  /** Decks filed directly in this folder. */
  deckCount: number;
  /** Cards those decks want today. */
  due: number;
  pinned?: boolean;
  expanded: boolean;
  onToggle: () => void;
  /** False when the folder has no decks to reveal, so it draws no chevron. */
  expandable?: boolean;
};

/**
 * FolderGroup — the phone's folder heading.
 *
 * A folder names a group, so it is a quiet label row rather than a card: a
 * small folder glyph, the name, what it holds, and the chevron that opens it.
 * The decks beneath keep their own card faces, which removes the card-inside-a-
 * card the shelf used to draw and lets the folder read as a section instead of
 * a container. The deck rows stay separate FlatList rows, so a long folder
 * remains virtualized.
 */
export function FolderGroup({
  name,
  icon,
  color,
  deckCount,
  due,
  pinned = false,
  expanded,
  onToggle,
  expandable = true,
}: FolderGroupProps) {
  // React Native Web maps DOM ARIA props, not `accessibilityState`, onto a
  // Pressable's rendered element; the accordion's open state must reach
  // assistive tech on web as `aria-expanded`.
  const webExpanded: object =
    Platform.OS === 'web' ? { 'aria-expanded': expanded } : {};
  const expansion = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  useEffect(() => {
    void timingTo(expansion, expanded ? 1 : 0, { duration: motion.fast });
    return () => expansion.stopAnimation();
  }, [expanded, expansion]);
  const empty = deckCount === 0;
  const reviewable = !empty && due > 0;
  const deckLabel = deckCount === 1 ? 'deck' : 'decks';
  // The due pill is the folder's one status mark; the meta line states what
  // the folder holds, so the number is never printed twice in one header.
  const metaLabel = empty ? 'Empty folder' : `${deckCount} ${deckLabel}`;
  const header = (
    <>
      <FolderGlyph icon={icon} color={color} size={32} />

      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {pinned && (
            <MaterialIcons name="push-pin" size={iconSize.xs} color={colors.outline} />
          )}
          <AppText
            variant="bodyLg"
            weight="semibold"
            numberOfLines={2}
            style={{ letterSpacing: -0.1, flexShrink: 1 }}
          >
            {name}
          </AppText>
        </View>

        <AppText variant="caption" tone="tertiary" numberOfLines={1} style={{ marginTop: 1 }}>
          {metaLabel}
        </AppText>
      </View>

      <ShelfStatusPill due={due} empty={empty} reviewable={reviewable} />

      {expandable ? (
        <Animated.View
          style={{
            transform: [
              {
                rotate: expansion.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['-90deg', '0deg'],
                }),
              },
            ],
          }}
        >
          <MaterialIcons name="expand-more" size={iconSize.lg} color={colors.outline} />
        </Animated.View>
      ) : null}
    </>
  );
  const headerStyle = {
    // A label row, not a card: the folder sits level with the page and the
    // decks under it are the only raised surfaces in the group.
    minHeight: 44,
    flex: 1,
    minWidth: 0,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    paddingLeft: 2,
    paddingRight: 2,
    paddingVertical: 8,
  };

  return (
    <View style={{ width: '100%' }}>
      {expandable ? (
        <HintPressable
          hint={expanded ? 'Collapse folder' : 'Expand folder'}
          testID="folder-group"
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          {...webExpanded}
          style={headerStyle}
        >
          {header}
        </HintPressable>
      ) : (
        <View testID="folder-group" style={headerStyle}>
          {header}
        </View>
      )}
    </View>
  );
}

/**
 * One slice of an open folder's deck body. A folder's decks are their own list
 * rows, so a long folder mounts a window instead of every deck. Every slice
 * carries the folder's raised card face with square top corners; only the last
 * slice rounds the bottom edge, which closes the header's silhouette.
 */
export function FolderBodySlice({
  first = false,
  last = false,
  entering = false,
  closing = false,
  index = 0,
  children,
}: {
  first?: boolean;
  last?: boolean;
  /** Start this slice at opacity 0 when its folder body is opening. */
  entering?: boolean;
  /** Fade this slice out before the collapsed row set removes it. */
  closing?: boolean;
  /** Position in the folder, used for the capped entrance stagger. */
  index?: number;
  children: React.ReactNode;
}) {
  const presence = useRef(new Animated.Value(1)).current;
  const collapse = useRef(new Animated.Value(1)).current;
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);
  const [heightConstrained, setHeightConstrained] = useState(false);
  const wasClosing = useRef(false);

  useEffect(() => {
    if (prefersReducedMotion()) {
      presence.setValue(closing ? 0 : 1);
      collapse.setValue(closing ? 0 : 1);
      setHeightConstrained(false);
      wasClosing.current = false;
      return;
    }

    if (closing) {
      wasClosing.current = true;
      setHeightConstrained(true);
      // An interrupted reopen may be part-way back up; continue from that
      // height instead of resetting to full and producing a snap.
      void timingTo(collapse, 0, { duration: motion.base, nativeDriver: false });
      void timingTo(presence, 0, { duration: motion.base });
      return () => {
        collapse.stopAnimation();
        presence.stopAnimation();
      };
    }

    if (entering) {
      if (wasClosing.current) {
        // A second tap during the close keeps the measured height attached
        // until the row has grown back, so it cannot jump to natural height.
        wasClosing.current = false;
        setHeightConstrained(true);
        let active = true;
        void timingTo(collapse, 1, {
          duration: motion.base,
          nativeDriver: false,
        }).then(() => {
          if (active) setHeightConstrained(false);
        });
        void timingTo(presence, 1, { duration: motion.base });
        return () => {
          active = false;
          collapse.stopAnimation();
          presence.stopAnimation();
        };
      }

      setHeightConstrained(false);
      collapse.setValue(1);
      presence.setValue(0);
      void timingTo(presence, 1, {
        duration: motion.base,
        delay: Math.min(index, 4) * 18,
      });
      return () => presence.stopAnimation();
    }

    wasClosing.current = false;
    setHeightConstrained(false);
    presence.setValue(1);
    collapse.setValue(1);
    return () => presence.stopAnimation();
  }, [closing, collapse, entering, index, presence]);

  return (
    <Animated.View
      accessibilityElementsHidden={closing || undefined}
      importantForAccessibility={closing ? 'no-hide-descendants' : undefined}
      {...(Platform.OS === 'web' ? { 'aria-hidden': closing || undefined } : {})}
      pointerEvents={closing ? 'none' : 'auto'}
      onLayout={(event) => {
        if (closing) return;
        const next = Math.round(event.nativeEvent.layout.height);
        setMeasuredHeight((current) => (Math.abs((current ?? 0) - next) > 1 ? next : current));
      }}
      style={{
        opacity: presence,
        transform: [
          {
            translateY: presence.interpolate({
              inputRange: [0, 1],
              outputRange: [6, 0],
            }),
          },
        ],
        ...((closing || heightConstrained) && measuredHeight != null
          ? {
              height: collapse.interpolate({
                inputRange: [0, 1],
                outputRange: [0, measuredHeight],
              }),
              overflow: 'hidden' as const,
            }
          : null),
      }}
    >
      <View
        style={{
          paddingTop: first ? 2 : 0,
          paddingBottom: last ? 10 : 6,
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}
