import { InvitationImageExpandButton, useInvitationImagePreview } from '@/components/invitations/InvitationImagePreview';
import { getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import type { ThemeColors } from '@/constants/theme';
import { creativeArtworkSource, resolveCreativeArtworkUrl, type CreativeTextField, type CreativeTextStyle } from '@/lib/api/invitations';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtworkCanvasText, useArtworkStylePreview } from './ArtworkCanvasText';
import { ArtworkEditorDock, ArtworkEditorHeader, type ArtworkEditorTool } from './ArtworkEditorDock';
import { ArtworkFontSizeControl } from './ArtworkFontSizeControl';
import { CreativeColorPicker } from './CreativeColorPicker';

interface Props {
  imageUrl: string;
  cleanImageUrl?: string | null;
  fields: CreativeTextField[];
  values: Record<string, string>;
  colors: ThemeColors;
  background: string;
  border: string;
  textStyles?: Record<string, CreativeTextStyle>;
  renderPreview: (values: Record<string, string>, signal: AbortSignal, textStyles: Record<string, CreativeTextStyle>) => Promise<string>;
  onApply: (values: Record<string, string>, image: string | undefined, textStyles: Record<string, CreativeTextStyle>) => void;
  onClose: () => void;
}

export function PreparedArtworkEditor({ imageUrl, cleanImageUrl, fields, values, colors, textStyles, renderPreview, onApply, onClose }: Props) {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { openImage, closeImage, isImageOpen, imageViewer } = useInvitationImagePreview(true);
  const isDark = useColorScheme() === 'dark';
  const palette = getInvitationPalette(isDark);
  const [draft, setDraft] = useState(() => Object.fromEntries(fields.map((field) => [
    field.key, values[field.key] ?? field.default_text,
  ])));
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>();
  const [sourceError, setSourceError] = useState(false);
  const [cleanReady, setCleanReady] = useState(false);
  const [draftStyles, setDraftStyles] = useState(textStyles ?? {});
  const [frame, setFrame] = useState<{ key: string; uri: string }>();
  const [loadedFrame, setLoadedFrame] = useState<{ key: string; uri: string }>();
  const [error, setError] = useState<{ key: string; message: string }>();
  const [retry, setRetry] = useState(0);
  const [focusedField, setFocusedField] = useState<string | undefined>(fields[0]?.key);
  const [tool, setTool] = useState<ArtworkEditorTool>();
  const [canvasSpace, setCanvasSpace] = useState<{ width: number; height: number }>();
  const [adjustingStyle, setAdjustingStyle] = useState(false);
  const stylePreview = useArtworkStylePreview(adjustingStyle);
  const dirty = fields.some((field) => draft[field.key].trim() !== field.default_text || draftStyles[field.key]);
  const previewKey = dirty ? JSON.stringify({ values: draft, styles: draftStyles }) : '';
  const activeFrame = frame?.key === previewKey ? frame : undefined;
  const activeError = error?.key === previewKey ? error.message : undefined;
  const ready = !previewKey || Boolean(loadedFrame?.key === previewKey && !activeError);
  const canApply = ready && !adjustingStyle;
  const ratio = dimensions ? dimensions.width / dimensions.height : undefined;
  const width = Math.max(1, Math.min(540, canvasSpace?.width ?? window.width - 32,
    ratio ? (canvasSpace?.height ?? window.height * 0.55) * ratio : Infinity));
  const height = ratio ? width / ratio : 150;
  const shortSide = dimensions ? Math.min(dimensions.width, dimensions.height) : 1;
  const selected = fields.find((field) => field.key === focusedField);
  const showFields = fields.length > 1 || fields.some((field) =>
    !selected || field.x == null || field.y == null || field.width == null || field.height == null);
  const selectedFontSize = selected?.fontSize;
  const canFormat = selectedFontSize != null && Boolean(dimensions);
  const tools = canFormat ? ['text', 'size', 'color'] as const : ['text'] as const;
  const currentStyle = selected ? draftStyles[selected.key] : undefined;
  const showLocalPreview = cleanReady && (adjustingStyle || Boolean(previewKey && previewKey !== loadedFrame?.key));

  const selectTool = (next?: ArtworkEditorTool) => {
    setAdjustingStyle(false);
    setTool(next);
  };

  const selectField = (field: CreativeTextField) => {
    if (field.fontSize == null && tool !== 'text') selectTool();
    setFocusedField(field.key);
  };

  const updateStyle = (field: CreativeTextField, change: CreativeTextStyle) => {
    setDraftStyles((current) => {
      const next = { ...current };
      const style = { ...current[field.key], ...change };
      if (style.fontSize === undefined || style.fontSize === field.fontSize) delete style.fontSize;
      if (style.color === undefined || style.color === field.color) delete style.color;
      if (Object.keys(style).length) next[field.key] = style;
      else delete next[field.key];
      return next;
    });
  };

  useEffect(() => {
    if (!previewKey || adjustingStyle || loadedFrame?.key === previewKey) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { values, styles } = JSON.parse(previewKey);
        const uri = await renderPreview(values, controller.signal, styles);
        if (!controller.signal.aborted) {
          setError(undefined);
          setFrame({ key: previewKey, uri });
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError({ key: previewKey, message: cause instanceof Error ? cause.message : 'تعذّر تجهيز المعاينة.' });
        }
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [adjustingStyle, loadedFrame?.key, previewKey, renderPreview, retry]);

  return (
    <Modal visible animationType="slide" onRequestClose={() => {
      if (isImageOpen) closeImage();
      else if (tool) selectTool();
      else onClose();
    }}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: palette.bgGradient[0], paddingTop: Math.max(10, insets.top) }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ArtworkEditorHeader title="تعديل كتابة القالب" saveLabel="تطبيق التعديلات" disabled={!canApply}
          palette={palette} onClose={onClose}
          onSave={() => onApply(draft, previewKey ? loadedFrame?.uri : undefined, draftStyles)} />
        <View style={[styles.workspace, { backgroundColor: palette.surfaceAlt }]}>
          {showFields ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              style={styles.fields} contentContainerStyle={styles.fieldList}>
              {fields.map((field) => {
                const active = field.key === focusedField;
                return (
                  <Pressable key={field.key} accessibilityRole="button" accessibilityState={{ selected: active }}
                    onPress={() => selectField(field)} style={[styles.fieldButton, {
                      backgroundColor: active ? palette.pillBg : palette.surface,
                      borderColor: active ? palette.pillBorder : palette.border,
                    }]}>
                    <ThemedText style={{ color: active ? palette.pillText : palette.text }}>{field.label}</ThemedText>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
          <View style={styles.canvas} onLayout={({ nativeEvent }) => setCanvasSpace(nativeEvent.layout)}>
            <View style={[styles.stage, { width, height }]}>
              <Image
                source={creativeArtworkSource(resolveCreativeArtworkUrl(imageUrl))}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                accessibilityLabel="صورة القالب"
                onLoad={({ source }) => {
                  if (source.width > 0 && source.height > 0) setDimensions({ width: source.width, height: source.height });
                  setSourceError(false);
                }}
                onError={() => setSourceError(true)}
              />
              {cleanImageUrl ? (
                <Image
                  source={creativeArtworkSource(resolveCreativeArtworkUrl(cleanImageUrl))}
                  style={[StyleSheet.absoluteFill, styles.hidden]}
                  onLoad={() => setCleanReady(true)}
                  onError={() => setCleanReady(false)}
                />
              ) : null}
              {showLocalPreview && cleanImageUrl ? fields.map((field) => {
                const { x, y, width: boxWidth, height: boxHeight } = field;
                const style = draftStyles[field.key];
                const fontSize = style?.fontSize ?? field.fontSize;
                const adjustingField = adjustingStyle && field.key === focusedField;
                if (x == null || y == null || boxWidth == null || boxHeight == null || fontSize == null
                  || (!adjustingField && !style && draft[field.key].trim() === field.default_text)) return null;
                return (
                  <View key={field.key} pointerEvents="none" style={[styles.liveText, {
                    left: `${x}%`, top: `${y}%`, width: `${boxWidth}%`, height: `${boxHeight}%`,
                  }]}>
                    <Image
                      source={creativeArtworkSource(resolveCreativeArtworkUrl(cleanImageUrl))}
                      style={{ position: 'absolute', width, height, left: -x * width / 100, top: -y * height / 100 }}
                      contentFit="fill"
                    />
                    <ArtworkCanvasText field={field} text={draft[field.key]}
                      shortSide={Math.min(width, height)} fontSize={fontSize} color={style?.color ?? field.color ?? '#ffffff'}
                      preview={adjustingField ? stylePreview : undefined} />
                  </View>
                );
              }) : null}
              {previewKey && !showLocalPreview && loadedFrame && loadedFrame !== activeFrame ? (
                <Image source={{ uri: loadedFrame.uri }} style={StyleSheet.absoluteFill} contentFit="fill" />
              ) : null}
              {activeFrame ? (
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                  <Image
                    key={activeFrame.key}
                    source={{ uri: activeFrame.uri }}
                    style={[StyleSheet.absoluteFill, (loadedFrame !== activeFrame || showLocalPreview) && styles.hidden]}
                    contentFit="fill"
                    accessibilityLabel="معاينة الكتابة المعدّلة"
                    cachePolicy="none"
                    onLoad={() => setLoadedFrame(activeFrame)}
                    onError={() => setError({ key: activeFrame.key, message: 'تعذّر عرض المعاينة.' })}
                  />
                </View>
              ) : null}
              {selected ? (
                <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => {
                  Keyboard.dismiss();
                  selectTool();
                  setFocusedField(undefined);
                }} />
              ) : null}
              {ratio ? fields.map((field) => field.x != null && field.y != null && field.width != null && field.height != null ? (
                <Pressable
                  key={field.key}
                  accessibilityRole="button"
                  accessibilityLabel={`اختيار ${field.label}`}
                  accessibilityState={{ selected: focusedField === field.key }}
                  onPress={() => selectField(field)}
                  style={[styles.hotspot, {
                    left: `${field.x}%`,
                    top: `${field.y}%`,
                    width: `${field.width}%`,
                    height: `${field.height}%`,
                    borderColor: focusedField === field.key ? palette.primary : 'transparent',
                  }]}
                />
              ) : null) : null}
              <InvitationImageExpandButton label="تكبير صورة القالب" disabled={sourceError} onPress={() => openImage({
                ...creativeArtworkSource(loadedFrame?.key === previewKey ? loadedFrame.uri : resolveCreativeArtworkUrl(imageUrl)), title: 'صورة القالب',
              })} />
            </View>
          </View>
          {sourceError ? (
            <ThemedText accessibilityLiveRegion="polite" style={[styles.rtl, { color: palette.dangerText }]}>
              تعذّر فتح صورة القالب.
            </ThemedText>
          ) : null}
          {activeError || !ready ? (
            <View style={styles.status}>
              <ThemedText accessibilityLiveRegion="polite"
                style={[styles.rtl, { flex: 1, color: activeError ? palette.dangerText : palette.muted }]}>
                {activeError || 'جارٍ تجهيز المعاينة…'}
              </ThemedText>
              {activeError ? (
                <Pressable accessibilityRole="button" onPress={() => {
                  setError(undefined);
                  setFrame(undefined);
                  setLoadedFrame(undefined);
                  setRetry((attempt) => attempt + 1);
                }} style={[styles.fieldButton, { backgroundColor: palette.pillBg, borderColor: palette.pillBorder }]}>
                  <ThemedText style={{ color: palette.pillText }}>إعادة المعاينة</ThemedText>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
        <ArtworkEditorDock tools={tools} active={selected ? tool : undefined} palette={palette} bottomInset={insets.bottom}
          disabled={!selected} scrollEnabled={!adjustingStyle} onSelect={selectTool}>
          {selected && tool === 'text' ? (
            <TextInput
              key={selected.key}
              autoFocus
              cursorColor={palette.primary}
              selectionColor={palette.primary}
              selectionHandleColor={palette.primary}
              accessibilityLabel={selected.label}
              placeholder={selected.label}
              placeholderTextColor={palette.muted}
              maxLength={255}
              multiline
              value={draft[selected.key]}
              onChangeText={(text) => setDraft((current) => ({ ...current, [selected.key]: text }))}
              style={[
                styles.rtl,
                styles.input,
                { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border },
              ]}
            />
          ) : null}
          {selected && tool === 'size' && canFormat && selectedFontSize != null ? (
            <ArtworkFontSizeControl
              key={selected.key}
              pixels={Math.max(1, Math.round((currentStyle?.fontSize ?? selectedFontSize) * shortSide / 100))}
              maximum={shortSide}
              palette={palette}
              onChange={(pixels) => updateStyle(selected, {
                fontSize: pixels === Math.max(1, Math.round(selectedFontSize * shortSide / 100))
                  ? undefined : pixels / shortSide * 100,
              })}
              onPreview={(pixels) => stylePreview.set({ fontSize: pixels / shortSide * 100 })}
              onSlidingChange={setAdjustingStyle}
            />
          ) : null}
          {selected && tool === 'color' && canFormat ? (
            <CreativeColorPicker
              key={`color-${selected.key}`}
              color={currentStyle?.color ?? selected.color ?? '#ffffff'}
              colors={colors}
              disabled={false}
              onChange={(color) => updateStyle(selected, { color })}
              onPreview={(color) => stylePreview.set({ color })}
              onInteractionChange={setAdjustingStyle}
            />
          ) : null}
        </ArtworkEditorDock>
      </KeyboardAvoidingView>
      {imageViewer}
    </Modal>
  );
}

const styles = StyleSheet.create({
  workspace: { flex: 1, minHeight: 0, padding: 12, gap: 6, direction: 'rtl' },
  canvas: { flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' },
  fields: { flexGrow: 0 },
  fieldList: { gap: 6 },
  fieldButton: { paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, minHeight: 38, justifyContent: 'center' },
  stage: { position: 'relative', direction: 'ltr', borderRadius: 14, overflow: 'hidden' },
  hidden: { opacity: 0 },
  liveText: { position: 'absolute', overflow: 'hidden', justifyContent: 'center' },
  hotspot: { position: 'absolute', borderWidth: 1.5 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { borderWidth: 1, borderRadius: 12, padding: 10, minHeight: 66, textAlignVertical: 'top', fontSize: 15, fontFamily: 'Tajawal-Medium' },
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
});
