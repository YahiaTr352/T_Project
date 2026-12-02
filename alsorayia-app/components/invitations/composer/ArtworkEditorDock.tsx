import type { InvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import type { ArtworkTextFormat } from './ArtworkCanvasText';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

const toolInfo = {
  text: { title: 'تحرير النص', label: 'تحرير', icon: 'create-outline' },
  font: { title: 'نوع الخط', label: 'الخط', icon: 'text-outline' },
  format: { title: 'تنسيق النص', label: 'تنسيق', icon: 'options-outline' },
  size: { title: 'حجم الخط', label: 'الحجم', icon: 'resize-outline' },
  color: { title: 'لون الخط', label: 'اللون', icon: 'color-palette-outline' },
} as const;

export type ArtworkEditorTool = keyof typeof toolInfo;
export const artworkEditorTools = ['text', 'font', 'format', 'size', 'color'] as const;

export function ArtworkFieldChip({ label, onPress, palette, active = false, disabled = false }: {
  label: string;
  onPress: () => void;
  palette: InvitationPalette;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active, disabled }} disabled={disabled} onPress={onPress}
      style={[styles.chip, {
        borderColor: active ? palette.primary : palette.border,
        backgroundColor: active ? palette.pillBg : palette.surface,
        opacity: disabled ? 0.5 : 1,
      }]}>
      <ThemedText style={[styles.chipLabel, { color: active ? palette.pillText : palette.text }]}>{label}</ThemedText>
    </Pressable>
  );
}

const fonts = [['tajawal', 'تجوال'], ['amiri', 'أميري']] as const;
const alignments = [['right', 'يمين'], ['center', 'وسط'], ['left', 'يسار']] as const;

export function ArtworkTypographyOptions({ tool, field, palette, disabled, onChange }: {
  tool: 'font' | 'format';
  field: ArtworkTextFormat;
  palette: InvitationPalette;
  disabled?: boolean;
  onChange: (style: Partial<ArtworkTextFormat>) => void;
}) {
  return (
    <View style={styles.optionRow}>
      {tool === 'font' ? fonts.map(([fontFamily, label]) => (
        <ArtworkFieldChip key={fontFamily} label={label} palette={palette} active={(field.fontFamily ?? 'tajawal') === fontFamily}
          disabled={disabled} onPress={() => onChange({ fontFamily })} />
      )) : (
        <>
          <ArtworkFieldChip label="عريض" palette={palette} active={field.bold} disabled={disabled}
            onPress={() => onChange({ bold: !field.bold })} />
          {alignments.map(([alignment, label]) => (
            <ArtworkFieldChip key={alignment} label={label} palette={palette} active={(field.alignment ?? 'center') === alignment}
              disabled={disabled} onPress={() => onChange({ alignment })} />
          ))}
        </>
      )}
    </View>
  );
}

interface HeaderProps {
  saveLabel: string;
  disabled: boolean;
  saving?: boolean;
  palette: InvitationPalette;
  onClose: () => void;
  onSave: () => void;
}

export function ArtworkEditorHeader({ saveLabel, disabled, saving = false, palette, onClose, onSave }: HeaderProps) {
  return (
    <View style={[styles.header, { backgroundColor: palette.surface, borderColor: palette.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="إلغاء" disabled={saving} onPress={onClose}
        style={[styles.close, { backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}>
        <Ionicons name="close" size={21} color={palette.text} />
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={saveLabel}
        accessibilityState={{ disabled, busy: saving }} disabled={disabled} onPress={onSave}
        style={[styles.save, { backgroundColor: disabled ? palette.surfaceAlt : palette.primary }]}>
        {saving ? <ActivityIndicator size="small" color={palette.primary} /> : null}
        <ThemedText style={[styles.saveLabel, { color: disabled ? palette.muted : '#FFFFFF' }]}>{saveLabel}</ThemedText>
      </Pressable>
    </View>
  );
}

interface DockProps {
  tools: readonly ArtworkEditorTool[];
  active?: ArtworkEditorTool;
  palette: InvitationPalette;
  bottomInset: number;
  disabled?: boolean;
  scrollEnabled?: boolean;
  onSelect: (tool?: ArtworkEditorTool) => void;
  actions?: ReactNode;
  children?: ReactNode;
}

export function ArtworkEditorAction({ label, accessibilityLabel = label, icon, palette, disabled, expanded, onPress }: {
  label: string;
  accessibilityLabel?: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  palette: InvitationPalette;
  disabled?: boolean;
  expanded?: boolean;
  onPress: () => void;
}) {
  const color = expanded ? palette.pillText : disabled ? palette.muted : palette.textSecondary;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled, expanded }}
      disabled={disabled} onPress={onPress}
      style={[styles.tool, styles.compactTool, expanded && { backgroundColor: palette.pillBg }]}>
      <Ionicons name={icon} size={21} color={color} />
      <ThemedText style={[styles.toolLabel, { color }]}>{label}</ThemedText>
    </Pressable>
  );
}

export function ArtworkEditorDock({ tools, active, palette, bottomInset, disabled, scrollEnabled = true, onSelect, actions, children }: DockProps) {
  const { height } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const open = (tool?: ArtworkEditorTool) => {
    Keyboard.dismiss();
    onSelect(tool);
  };

  return (
    <View testID="artwork-editor-dock" style={[styles.dock, { backgroundColor: palette.surface, borderColor: palette.border, paddingBottom: Math.max(8, bottomInset) }]}>
      {active && children ? (
        <View style={[styles.panel, { borderColor: palette.border }]}>
          <View style={styles.panelHeader}>
            <ThemedText accessibilityRole="header" style={[styles.panelTitle, { color: palette.text }]}>{toolInfo[active].title}</ThemedText>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق لوحة الأداة" onPress={() => open()}
              style={[styles.finish, { backgroundColor: palette.pillBg }]}>
              <ThemedText style={[styles.saveLabel, { color: palette.pillText }]}>تم</ThemedText>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" scrollEnabled={scrollEnabled}
            style={{ flexGrow: 0, maxHeight: Math.max(105, height * 0.32) }} contentContainerStyle={styles.panelBody}>
            {children}
          </ScrollView>
        </View>
      ) : null}
      {!active || !keyboardVisible ? (
        <ScrollView testID="artwork-editor-toolbar" horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
          bounces={false} style={styles.toolbar} contentContainerStyle={styles.tools}>
          {actions}
          {tools.map((tool) => {
            const { title, label, icon } = toolInfo[tool];
            const selected = tool === active;
            const color = selected ? palette.pillText : disabled ? palette.muted : palette.textSecondary;
            return (
              <Pressable key={tool} accessibilityRole="tab" accessibilityLabel={title}
                accessibilityState={{ selected, disabled }} disabled={disabled}
                onPress={() => open(selected ? undefined : tool)}
                style={[styles.tool, actions ? styles.compactTool : undefined, { backgroundColor: selected ? palette.pillBg : 'transparent' }]}>
                <Ionicons name={icon} size={21} color={color} />
                <ThemedText style={[styles.toolLabel, { color }]}>{label}</ThemedText>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 42, borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, justifyContent: 'center' },
  chipLabel: { fontFamily: 'Tajawal-Bold', fontSize: 14, lineHeight: 21, textAlign: Platform.OS === 'android' ? 'auto' : 'right', writingDirection: 'rtl' },
  optionRow: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  header: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 10, borderBottomWidth: 1 },
  close: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  save: { minHeight: 42, paddingHorizontal: 11, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
  saveLabel: { fontFamily: 'Tajawal-Bold', fontSize: 14, lineHeight: 21 },
  dock: { borderTopWidth: 1 },
  panel: { borderBottomWidth: 1 },
  panelHeader: { direction: 'rtl', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8 },
  panelTitle: { fontFamily: 'Tajawal-Bold', fontSize: 16, lineHeight: 23 },
  finish: { minHeight: 38, paddingHorizontal: 14, borderRadius: 12, justifyContent: 'center' },
  panelBody: { paddingHorizontal: 16, paddingTop: 7, paddingBottom: 12, gap: 8 },
  toolbar: { direction: 'rtl', flexGrow: 0 },
  tools: { flexGrow: 1, justifyContent: 'space-evenly', paddingHorizontal: 8, paddingTop: 5, gap: 3 },
  tool: { minWidth: 56, minHeight: 53, borderRadius: 12, paddingHorizontal: 6, paddingVertical: 4, alignItems: 'center', justifyContent: 'center', gap: 2 },
  compactTool: { minWidth: 44, paddingHorizontal: 3 },
  toolLabel: { textAlign: 'center', fontFamily: 'Tajawal-Bold', fontSize: 13, lineHeight: 19 },
});
