import { cardShadowStyle, getTemplateVisualMeta, type InvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import { Skeleton } from '@/components/ui/skeleton';
import type { InvitationTemplate } from '@/lib/api/invitations';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { composerStyles } from './composerStyles';

const PILL_RADIUS = 18;
const PLACEHOLDER_WIDTHS = [78, 84, 98, 82];

function SelectionShimmer({ isDark }: { isDark: boolean }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: 520, reduceMotion: ReduceMotion.System });
  }, [progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: `${(1 - progress.value * 2) * 100}%` as `${number}%` }],
  }));

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shimmerClip]}>
      <Animated.View style={[StyleSheet.absoluteFill, animatedStyle]}>
        <LinearGradient
          colors={['transparent', isDark ? 'rgba(167,243,208,0.08)' : 'rgba(255,255,255,0.24)', 'transparent']}
          locations={[0.32, 0.5, 0.68]}
          start={{ x: 0, y: 0.65 }}
          end={{ x: 1, y: 0.35 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

export function InvitationTypeSkeleton({ palette }: { palette: InvitationPalette }) {
  const reduceMotion = useReducedMotion();
  return (
    <View accessible accessibilityLabel="جارٍ تحميل أنواع الدعوات" accessibilityState={{ busy: true }}>
      <Skeleton.Group
        animation={reduceMotion ? 'none' : 'shimmer'}
        duration={1750}
        baseColor={palette.isDark ? palette.surface : palette.border}
        highlightColor={palette.isDark ? palette.surfaceSoft : palette.surfaceAlt}>
        <View style={composerStyles.visualCardsRow}>
          {PLACEHOLDER_WIDTHS.map((width) => (
            <Skeleton key={width} width={0} height={124} borderRadius={18} style={styles.cardPlaceholder} />
          ))}
        </View>
        <View style={styles.row}>
          {PLACEHOLDER_WIDTHS.map((width) => (
            <Skeleton key={width} width={width} height={40} borderRadius={PILL_RADIUS} />
          ))}
        </View>
      </Skeleton.Group>
    </View>
  );
}

export function InvitationTypePills({ templates, selectedKey, palette, onSelect }: {
  templates: InvitationTemplate[];
  selectedKey: string | null;
  palette: InvitationPalette;
  onSelect: (template: InvitationTemplate) => void;
}) {
  if (templates.length === 0) return null;

  return (
    <View style={styles.row}>
      {templates.map((template) => {
        const selected = template.key === selectedKey;
        const { dotColor } = getTemplateVisualMeta(template.key);
        return (
          <Pressable
            key={template.key}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onSelect(template)}
            style={({ pressed }) => [
              styles.pill,
              cardShadowStyle(palette),
              {
                borderColor: selected ? palette.primary : palette.border,
                backgroundColor: selected ? palette.pillBg : palette.surface,
                opacity: pressed ? 0.82 : 1,
              },
            ]}>
            {selected && <SelectionShimmer isDark={palette.isDark} />}
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <ThemedText style={[styles.label, { color: selected ? palette.pillText : palette.textSecondary }]}>
              {template.name}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 14 },
  cardPlaceholder: { flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: PILL_RADIUS,
    borderWidth: 1,
  },
  shimmerClip: { borderRadius: PILL_RADIUS, overflow: 'hidden' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontFamily: 'Tajawal-Bold', fontSize: 12.5 },
});
