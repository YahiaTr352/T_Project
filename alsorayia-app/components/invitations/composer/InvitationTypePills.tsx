import { cardShadowStyle, getTemplateVisualMeta, type InvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import type { InvitationTemplate } from '@/lib/api/invitations';
import { Pressable, StyleSheet, View } from 'react-native';
import { composerStyles } from './composerStyles';

const PILL_RADIUS = 18;
// Match the built-in invitation types on the initial load, before the API returns their labels.
const DEFAULT_VISUAL_KEYS = ['event_invitation', 'wedding', 'reminder', 'greeting'];
const DEFAULT_PILLS = [
  { key: 'announcement', name: 'إعلان عام' },
  { key: 'general', name: 'رسالة عامة' },
  { key: 'condolences', name: 'تعزية ومواساة' },
  { key: 'urgent_alert', name: 'تنبيه عاجل' },
];

function PillContents({ name, textColor, dotColor, hidden = false }: {
  name: string;
  textColor: string;
  dotColor: string;
  hidden?: boolean;
}) {
  return (
    <View style={[styles.pillContents, hidden && styles.hiddenContents]}>
      <View style={[styles.dot, { backgroundColor: dotColor }]} />
      <ThemedText style={[styles.label, { color: textColor }]}>{name}</ThemedText>
    </View>
  );
}

export function InvitationTypeSkeleton({ palette, visualTemplates, pillTemplates }: {
  palette: InvitationPalette;
  visualTemplates: InvitationTemplate[];
  pillTemplates: InvitationTemplate[];
}) {
  const hasTemplates = visualTemplates.length > 0 || pillTemplates.length > 0;
  const visualKeys = hasTemplates ? visualTemplates.map(({ key }) => key) : DEFAULT_VISUAL_KEYS;
  const pills = hasTemplates ? pillTemplates : DEFAULT_PILLS;
  const placeholderColor = {
    backgroundColor: palette.isDark ? palette.surfaceSoft : palette.border,
    borderColor: palette.border,
  };
  const shadow = cardShadowStyle(palette);

  return (
    <View accessible accessibilityLabel="جارٍ تحميل أنواع الدعوات" accessibilityState={{ busy: true }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {visualKeys.length > 0 && (
          <View style={composerStyles.visualCardsRow}>
            {visualKeys.map((key) => (
              <View key={key} style={[composerStyles.visualCard, shadow, placeholderColor, styles.cardBorder]} />
            ))}
          </View>
        )}
        {pills.length > 0 && (
          <View style={styles.row}>
            {pills.map(({ key, name }) => (
              <View key={key} style={[styles.pill, shadow, placeholderColor]}>
                <PillContents name={name} textColor={palette.textSecondary} dotColor={palette.primary} hidden />
              </View>
            ))}
          </View>
        )}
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
                backgroundColor: selected ? palette.surfaceSoft : palette.surface,
                opacity: pressed ? 0.82 : 1,
              },
            ]}>
            <PillContents
              name={template.name}
              textColor={selected ? palette.pillText : palette.textSecondary}
              dotColor={dotColor}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 14 },
  cardBorder: { borderWidth: 1 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: PILL_RADIUS,
    borderWidth: 1,
  },
  pillContents: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hiddenContents: { opacity: 0 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontFamily: 'Tajawal-Bold', fontSize: 12.5 },
});
