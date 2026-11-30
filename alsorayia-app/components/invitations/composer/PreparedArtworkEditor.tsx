import { InvitationImageExpandButton, useInvitationImagePreview } from '@/components/invitations/InvitationImagePreview';
import { getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import type { ThemeColors } from '@/constants/theme';
import { creativeArtworkSource, resolveCreativeArtworkUrl, type CreativeTextField, type CreativeTextStyle } from '@/lib/api/invitations';
import { Image } from 'expo-image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtworkCanvasInput, ArtworkCanvasText, useArtworkStylePreview } from './ArtworkCanvasText';
import { ArtworkEditorDock, ArtworkEditorHeader, ArtworkFieldChip, ArtworkTypographyOptions, artworkEditorTools, type ArtworkEditorTool } from './ArtworkEditorDock';
import { ArtworkFontSizeControl } from './ArtworkFontSizeControl';
import { CreativeColorPicker } from './CreativeColorPicker';
import type { ArtworkRegion } from './artworkFieldSize';
import { useArtworkCanvasViewport } from './useArtworkCanvasViewport';

function hasArtworkRegion(field: CreativeTextField): field is CreativeTextField & ArtworkRegion {
  return [field.x, field.y, field.width, field.height].every(Number.isFinite);
}

const textOnly = ['text'] as const;
type ArtworkRequest = { key: string; controller: AbortController; response: Promise<string> };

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
  const [adjustingStyle, setAdjustingStyle] = useState(false);
  const [applying, setApplying] = useState(false);
  const pendingArtwork = useRef<ArtworkRequest | null>(null);
  const applyingRef = useRef(false);
  const stylePreview = useArtworkStylePreview(adjustingStyle);
  const dirty = fields.some((field) => draft[field.key].trim() !== field.default_text || draftStyles[field.key]);
  const previewKey = dirty ? JSON.stringify({ values: draft, styles: draftStyles }) : '';
  const activeFrame = frame?.key === previewKey ? frame : undefined;
  const activeError = error?.key === previewKey ? error.message : undefined;
  const ready = !previewKey || Boolean(loadedFrame?.key === previewKey && !activeError);
  const canApply = !applying && !adjustingStyle;
  const shortSide = dimensions ? Math.min(dimensions.width, dimensions.height) : 1;
  const selected = fields.find((field) => field.key === focusedField);
  const inlineField = tool === 'text' && selected && dimensions && hasArtworkRegion(selected) ? selected : undefined;
  const editingFieldCenter = inlineField ? inlineField.y + inlineField.height / 2 : undefined;
  const { width, height, scrollRef, scrollEnabled, onLayout, holdScale, releaseScale } = useArtworkCanvasViewport(dimensions, editingFieldCenter);
  const displayShortSide = Math.min(width, height);
  const showFields = fields.length > 1 || !selected || !hasArtworkRegion(selected);
  const selectedFontSize = selected?.fontSize;
  const canFormat = selectedFontSize != null && Number.isFinite(selectedFontSize);
  const tools = selected && !canFormat ? textOnly : artworkEditorTools;
  const currentStyle = selected ? draftStyles[selected.key] : undefined;
  const showLocalPreview = cleanReady && (inlineField !== undefined || adjustingStyle || Boolean(previewKey && previewKey !== loadedFrame?.key));
  const showPreviewStatus = activeError || (!ready && !showLocalPreview);
  const originalPixels = Math.max(1, Math.round((selectedFontSize ?? 0) * shortSide / 100));
  const openingPixels = Math.max(1, Math.round((selected ? textStyles?.[selected.key]?.fontSize ?? selectedFontSize ?? 0 : 0) * shortSide / 100));
  const minimumPixels = Math.min(originalPixels, openingPixels, Math.max(1, Math.ceil(shortSide * 0.02)));
  const originalSource = useMemo(() => creativeArtworkSource(resolveCreativeArtworkUrl(imageUrl)), [imageUrl]);
  const cleanSource = useMemo(() => cleanImageUrl ? creativeArtworkSource(resolveCreativeArtworkUrl(cleanImageUrl)) : undefined, [cleanImageUrl]);

  useEffect(() => {
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      releaseScale();
      setTool((current) => current === 'text' ? undefined : current);
    });
    return () => hide.remove();
  }, [releaseScale]);

  const selectTool = (next?: ArtworkEditorTool) => {
    if (next === 'text' && selected && dimensions && hasArtworkRegion(selected)) {
      holdScale();
    } else if (tool === 'text' && next !== 'text') {
      if (!Keyboard.isVisible()) releaseScale();
      Keyboard.dismiss();
    }
    setAdjustingStyle(false);
    setTool(next);
  };

  const editField = (field: CreativeTextField) => {
    if (dimensions && hasArtworkRegion(field)) holdScale();
    setFocusedField(field.key);
    setAdjustingStyle(false);
    setTool('text');
  };

  const updateStyle = (field: CreativeTextField, change: CreativeTextStyle) => {
    setDraftStyles((current) => {
      const next = { ...current };
      const style = { ...current[field.key], ...change };
      for (const property of Object.keys(change) as (keyof CreativeTextStyle)[]) {
        if (style[property] === undefined || style[property] === field[property]) delete style[property];
      }
      const properties = Object.keys(style) as (keyof CreativeTextStyle)[];
      if (properties.length === Object.keys(current[field.key] ?? {}).length
        && properties.every((property) => style[property] === current[field.key]?.[property])) return current;
      if (properties.length) next[field.key] = style;
      else delete next[field.key];
      return next;
    });
  };

  const requestArtwork = useCallback((key: string): ArtworkRequest => {
    if (pendingArtwork.current?.key === key && !pendingArtwork.current.controller.signal.aborted) return pendingArtwork.current;
    pendingArtwork.current?.controller.abort();
    const controller = new AbortController();
    const { values, styles } = JSON.parse(key);
    const response = Promise.resolve().then(() => renderPreview(values, controller.signal, styles));
    const request = { key, controller, response };
    pendingArtwork.current = request;
    const clear = () => {
      if (pendingArtwork.current === request) pendingArtwork.current = null;
    };
    void response.then(clear, clear);
    return request;
  }, [renderPreview]);

  useEffect(() => () => pendingArtwork.current?.controller.abort(), []);

  useEffect(() => {
    if (pendingArtwork.current?.key !== previewKey) pendingArtwork.current?.controller.abort();
    if (!previewKey || adjustingStyle || applying || activeError || frame?.key === previewKey) return;
    const timer = setTimeout(async () => {
      const { response, controller } = requestArtwork(previewKey);
      try {
        const uri = await response;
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
    return () => clearTimeout(timer);
  }, [activeError, adjustingStyle, applying, frame?.key, previewKey, requestArtwork, retry]);

  const apply = async () => {
    if (!canApply || applyingRef.current) return;
    Keyboard.dismiss();
    if (!previewKey || (activeFrame && !activeError)) {
      onApply(draft, activeFrame?.uri, draftStyles);
      return;
    }
    applyingRef.current = true;
    setApplying(true);
    setError(undefined);
    const { response, controller } = requestArtwork(previewKey);
    try {
      const uri = await response;
      if (!controller.signal.aborted) onApply(draft, uri, draftStyles);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError({ key: previewKey, message: cause instanceof Error ? cause.message : 'تعذّر تجهيز المعاينة.' });
      }
    } finally {
      applyingRef.current = false;
      if (!controller.signal.aborted) setApplying(false);
    }
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => {
      if (applyingRef.current) return;
      if (isImageOpen) closeImage();
      else if (tool) selectTool();
      else onClose();
    }}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: palette.bgGradient[0], paddingTop: Math.max(10, insets.top) }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ArtworkEditorHeader saveLabel="تطبيق التعديلات" disabled={!canApply} saving={applying}
          palette={palette} onClose={onClose} onSave={() => void apply()} />
        <View pointerEvents={applying ? 'none' : 'auto'} style={[styles.workspace, { backgroundColor: palette.surfaceAlt }]}>
          {showFields ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              style={styles.fields} contentContainerStyle={styles.fieldList}>
              {fields.map((field) => (
                <ArtworkFieldChip key={field.key} label={field.label} palette={palette}
                  active={field.key === focusedField} onPress={() => editField(field)} />
              ))}
            </ScrollView>
          ) : null}
          <ScrollView ref={scrollRef} testID="prepared-artwork-viewport" style={styles.canvas} contentContainerStyle={styles.canvasContent}
            scrollEnabled={scrollEnabled} onLayout={onLayout} keyboardShouldPersistTaps="always" removeClippedSubviews={false}>
            <View testID="prepared-artwork-stage" style={[styles.stage, { width, height }]}>
              <Image
                source={originalSource}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                transition={0}
                accessibilityLabel="صورة القالب"
                onLoad={({ source }) => {
                  const { width, height } = source;
                  if (width > 0 && height > 0) {
                    setDimensions((previous) => previous?.width === width && previous.height === height ? previous : { width, height });
                  }
                  setSourceError(false);
                }}
                onError={() => setSourceError(true)}
              />
              {cleanSource ? (
                <Image
                  source={cleanSource}
                  testID="prepared-artwork-clean-source"
                  style={[StyleSheet.absoluteFill, styles.hidden]}
                  onLoad={() => setCleanReady(true)}
                  onError={() => setCleanReady(false)}
                />
              ) : null}
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {[loadedFrame, activeFrame === loadedFrame ? undefined : activeFrame].map((preview) => preview ? (
                  <Image key={preview.key} source={{ uri: preview.uri }}
                    style={[StyleSheet.absoluteFill, (preview !== loadedFrame || showLocalPreview || !previewKey) && styles.hidden]}
                    contentFit="fill" transition={0}
                    accessibilityLabel={preview === activeFrame ? 'معاينة الكتابة المعدّلة' : undefined}
                    onLoad={() => { if (preview === activeFrame) setLoadedFrame(preview); }}
                    onError={() => { if (preview === activeFrame) setError({ key: preview.key, message: 'تعذّر عرض المعاينة.' }); }} />
                ) : null)}
              </View>
              {selected ? (
                <Pressable testID="prepared-artwork-background" accessible={false} style={StyleSheet.absoluteFill} onPress={() => {
                  selectTool();
                  if (tool !== 'text') setFocusedField(undefined);
                }} />
              ) : null}
              {dimensions ? fields.filter(hasArtworkRegion).map((field) => {
                const { x, y, width: boxWidth, height: boxHeight } = field;
                const style = draftStyles[field.key];
                const format = { ...field, ...style };
                const fontSize = Math.max(100 / shortSide, format.fontSize ?? 5);
                const color = format.color ?? '#ffffff';
                const selectedField = field.key === focusedField;
                const editing = field.key === inlineField?.key;
                const adjustingField = adjustingStyle && selectedField;
                const drawLocal = showLocalPreview && (adjustingField || style || draft[field.key].trim() !== field.default_text);
                const position = { left: `${x}%`, top: `${y}%`, width: `${boxWidth}%`, height: `${boxHeight}%` } as const;
                const border = { borderColor: selectedField ? palette.primary : 'transparent' };
                return (
                  <View key={field.key} testID={`prepared-artwork-field-${field.key}`} pointerEvents="box-none"
                    style={[styles.region, position, selectedField && styles.selectedRegion]}>
                    {editing || drawLocal ? (
                      <View pointerEvents={editing ? 'auto' : 'none'} style={[styles.liveText,
                        editing && !cleanReady && { backgroundColor: palette.surfaceAlt }]}>
                        {cleanSource && cleanReady ? <Image source={cleanSource}
                          style={{ position: 'absolute', width, height, left: -x * width / 100, top: -y * height / 100 }}
                          contentFit="fill" transition={0} /> : null}
                        {editing ? (
                          <ArtworkCanvasInput field={format} text={draft[field.key]} label={field.label}
                            fontSize={displayShortSide * fontSize / 100} color={cleanReady ? color : palette.text} accent={palette.primary}
                            editable={!applying}
                            onChangeText={(text) => setDraft((current) => ({ ...current, [field.key]: text }))} />
                        ) : (
                          <ArtworkCanvasText field={format} text={draft[field.key]} shortSide={displayShortSide}
                            fontSize={fontSize} color={color} preview={adjustingField ? stylePreview : undefined} />
                        )}
                      </View>
                    ) : null}
                    {editing ? <View pointerEvents="none" style={[styles.hotspot, border]} /> : (
                      <Pressable accessibilityRole="button" accessibilityLabel={`اختيار ${field.label}`}
                        accessibilityState={{ selected: selectedField }} onPress={() => editField(field)}
                        style={[styles.hotspot, border]} />
                    )}
                  </View>
                );
              }) : null}
              <InvitationImageExpandButton label="تكبير صورة القالب" disabled={sourceError} onPress={() => {
                if (tool === 'text') selectTool();
                openImage({ ...creativeArtworkSource(loadedFrame?.key === previewKey ? loadedFrame.uri : originalSource.uri), title: 'صورة القالب' });
              }} />
            </View>
          </ScrollView>
          {sourceError ? (
            <ThemedText accessibilityLiveRegion="polite" style={[styles.rtl, { color: palette.dangerText }]}>
              تعذّر فتح صورة القالب.
            </ThemedText>
          ) : null}
          {showPreviewStatus ? (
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
        {!inlineField && <View pointerEvents={applying ? 'none' : 'auto'}>
          <ArtworkEditorDock tools={tools} active={selected ? tool : undefined} palette={palette} bottomInset={insets.bottom}
            disabled={!selected || !dimensions || applying} scrollEnabled={tool !== 'color' || !adjustingStyle} onSelect={selectTool}>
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
              editable={!applying}
              value={draft[selected.key]}
              onChangeText={(text) => setDraft((current) => ({ ...current, [selected.key]: text }))}
              style={[
                styles.rtl,
                styles.input,
                { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border },
              ]}
            />
          ) : null}
          {selected && canFormat && (tool === 'font' || tool === 'format') ? (
            <ArtworkTypographyOptions tool={tool} field={{ ...selected, ...currentStyle }} palette={palette}
              onChange={(style) => updateStyle(selected, style)} />
          ) : null}
          {selected && tool === 'size' && canFormat && selectedFontSize != null ? (
            <ArtworkFontSizeControl
              key={selected.key}
              pixels={Math.max(1, Math.round((currentStyle?.fontSize ?? selectedFontSize) * shortSide / 100))}
              minimum={minimumPixels}
              maximum={shortSide}
              palette={palette}
              onChange={(pixels) => updateStyle(selected, {
                fontSize: selectedFontSize > 0 && pixels === originalPixels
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
        </View>}
      </KeyboardAvoidingView>
      {imageViewer}
    </Modal>
  );
}

const styles = StyleSheet.create({
  workspace: { flex: 1, minHeight: 0, padding: 12, gap: 6, direction: 'rtl' },
  canvas: { flex: 1, minHeight: 0 },
  canvasContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  fields: { flexGrow: 0 },
  fieldList: { gap: 6 },
  fieldButton: { paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, minHeight: 38, justifyContent: 'center' },
  stage: { position: 'relative', direction: 'ltr', borderRadius: 14, overflow: 'hidden' },
  hidden: { opacity: 0 },
  region: { position: 'absolute' },
  selectedRegion: { zIndex: 1 },
  liveText: { ...StyleSheet.absoluteFill, overflow: 'hidden', justifyContent: 'center' },
  hotspot: { ...StyleSheet.absoluteFill, borderWidth: 1.5 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { borderWidth: 1, borderRadius: 12, padding: 10, minHeight: 66, textAlignVertical: 'top', fontSize: 15, fontFamily: 'Tajawal-Medium' },
  rtl: { writingDirection: 'rtl', textAlign: 'right' },
});
