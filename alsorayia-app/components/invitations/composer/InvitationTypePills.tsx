import { cardShadowStyle, getTemplateVisualMeta, type InvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import type { InvitationTemplate } from '@/lib/api/invitations';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';
import { composerStyles } from './composerStyles';

const PILL_RADIUS = 18;
const PLACEHOLDER_WIDTHS = [78, 84, 98, 82];
const gradientDirection = { start: { x: 0, y: 0.65 }, end: { x: 1, y: 0.35 } };

export function InvitationTypeSkeleton({ palette }: { palette: InvitationPalette }) {
  const colors = palette.isDark
    ? [palette.surface, palette.surfaceSoft] as const
    : [palette.border, palette.surfaceAlt] as const;

  return (
    <View accessible accessibilityLabel="جارٍ تحميل أنواع الدعوات" accessibilityState={{ busy: true }}>
      <View style={composerStyles.visualCardsRow}>
        {PLACEHOLDER_WIDTHS.map((width) => (
          <LinearGradient key={width} colors={colors} {...gradientDirection} style={styles.cardPlaceholder} />
        ))}
      </View>
      <View style={styles.row}>
        {PLACEHOLDER_WIDTHS.map((width) => (
          <LinearGradient key={width} colors={colors} {...gradientDirection} style={[styles.pillPlaceholder, { width }]} />
        ))}
      </View>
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
                backgroundColor: palette.surface,
                opacity: pressed ? 0.82 : 1,
              },
            ]}>
            {selected && (
              <LinearGradient
                pointerEvents="none"
                colors={[palette.pillBg, palette.surfaceSoft]}
                {...gradientDirection}
                style={[StyleSheet.absoluteFill, styles.pillBackground]}
              />
            )}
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
  cardPlaceholder: { flex: 1, height: 124, borderRadius: 18 },
  pillPlaceholder: { height: 40, borderRadius: PILL_RADIUS },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: PILL_RADIUS,
    borderWidth: 1,
  },
  pillBackground: { borderRadius: PILL_RADIUS, overflow: 'hidden' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontFamily: 'Tajawal-Bold', fontSize: 12.5 },
});
