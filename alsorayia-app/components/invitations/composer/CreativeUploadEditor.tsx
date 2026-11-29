import { InvitationImageExpandButton, useInvitationImagePreview } from '@/components/invitations/InvitationImagePreview';
import { getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import type { ThemeColors } from '@/constants/theme';
import type { CreativeTextStyle, CreativeUploadField } from '@/lib/api/invitations';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
  type GestureResponderEvent,
  type ViewProps,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtworkCanvasText, artworkTextStyle, useArtworkStylePreview } from './ArtworkCanvasText';
import { ArtworkEditorDock, ArtworkEditorHeader, type ArtworkEditorTool } from './ArtworkEditorDock';
import { ArtworkFontSizeControl } from './ArtworkFontSizeControl';
import { CreativeColorPicker } from './CreativeColorPicker';
import { growArtworkField, type ArtworkRegion } from './artworkFieldSize';

type Region = ArtworkRegion;
type Point = Pick<Region, 'x' | 'y'>;
type FieldDrag = { field: CreativeUploadField; origin: Point; resize: boolean; region: Region; stageWidth: number; stageHeight: number };
type DragPreview = { id: number; region: Region };
type Preview = { design: string; proof: string };
export type PreparedCreativeUpload = Preview & { fields: CreativeUploadField[] };

const maxFields = 12;
const defaultFieldRegion = { x: 32, y: 44, width: 36, height: 12 };
const selectionToolbarWidth = 166;
const selectionToolbarHeight = 44;
const fonts = [['tajawal', 'تجوال'], ['amiri', 'أميري']] as const;
const alignments = [['right', 'يمين'], ['center', 'وسط'], ['left', 'يسار']] as const;
const uploadTools = ['text', 'font', 'format', 'size', 'color'] as const;
// Android aligns its native paragraph to the start of the explicit RTL direction.
const arabicTextAlign = Platform.OS === 'android' ? 'auto' : 'right';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function FieldChip({ label, onPress, palette, active = false, disabled = false }: {
  label: string;
  onPress: () => void;
  palette: ReturnType<typeof getInvitationPalette>;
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
      <ThemedText style={[styles.label, { color: active ? palette.pillText : palette.text }]}>{label}</ThemedText>
    </Pressable>
  );
}

type InlineTextProps = {
  field: CreativeUploadField;
  fontSize: number;
  accent: string;
  onChangeText: (text: string) => void;
  editable: boolean;
};

function InlineArtworkInput({ field, fontSize, accent, onChangeText, editable }: InlineTextProps) {
  const [contentHeight, setContentHeight] = useState(0);
  const lineHeight = fontSize * 1.2;
  return (
    <TextInput
      autoFocus allowFontScaling={false} multiline maxLength={255} editable={editable}
      accessibilityLabel="النص" value={field.text} onChangeText={onChangeText}
      placeholder="النص" placeholderTextColor={field.color}
      cursorColor={accent} selectionColor={accent} selectionHandleColor={accent} underlineColorAndroid="transparent"
      onContentSizeChange={Platform.OS === 'android' ? undefined : ({ nativeEvent }) => {
        setContentHeight(Math.ceil(nativeEvent.contentSize.height));
      }}
      style={[styles.inlineText, artworkTextStyle(field), { fontSize, lineHeight, color: field.color,
        height: Platform.OS === 'android' ? '100%' : Math.max(lineHeight, contentHeight),
      }]}
    />
  );
}

function MovingField({ field, preview, stylePreview, sizeBaseline, neighbours, canvasWidth, canvasHeight, textInput, style, children, ...props }: ViewProps & {
  field: CreativeUploadField;
  preview: SharedValue<DragPreview | null>;
  stylePreview?: SharedValue<CreativeTextStyle | null>;
  sizeBaseline?: CreativeUploadField;
  neighbours?: readonly Region[];
  canvasWidth: number;
  canvasHeight: number;
  textInput?: Pick<InlineTextProps, 'accent' | 'onChangeText' | 'editable'>;
}) {
  const { id, x, y, width, height, fontSize } = field;
  const animated = useAnimatedStyle(() => {
    const moving = preview.get();
    const liveFontSize = stylePreview?.get()?.fontSize;
    const region = moving?.id === id ? moving.region
      : sizeBaseline && liveFontSize != null
        ? growArtworkField(sizeBaseline, liveFontSize, neighbours ?? [])
        : null;
    return {
      width: `${region?.width ?? width}%` as const,
      height: `${region?.height ?? height}%` as const,
      transform: [
        { translateX: region ? (region.x - x) * canvasWidth / 100 : 0 },
        { translateY: region ? (region.y - y) * canvasHeight / 100 : 0 },
      ],
    };
  });
  const shortSide = Math.min(canvasWidth, canvasHeight);
  return (
    <Animated.View {...props} style={[style, { left: `${x}%`, top: `${y}%` }, animated]}>
      <View pointerEvents={textInput ? 'auto' : 'none'} style={styles.fieldPreview}>
        {textInput ? (
          <InlineArtworkInput {...textInput} field={field} fontSize={shortSide * fontSize / 100} />
        ) : (
          <ArtworkCanvasText field={field} text={field.text || field.label || 'النص'}
            shortSide={shortSide} fontSize={fontSize} color={field.color} preview={stylePreview} />
        )}
      </View>
      {children}
    </Animated.View>
  );
}

interface Props {
  imageUri: string;
  initial?: PreparedCreativeUpload;
  colors: ThemeColors;
  onClose: () => void;
  onApply: (prepared?: PreparedCreativeUpload) => void;
  renderPreview: (fields: CreativeUploadField[]) => Promise<Preview>;
}

export function CreativeUploadEditor({ imageUri, initial, colors, onClose, onApply, renderPreview }: Props) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { openImage, closeImage, isImageOpen, imageViewer } = useInvitationImagePreview(true);
  const isDark = useColorScheme() === 'dark';
  const palette = getInvitationPalette(isDark);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>();
  const [sourceError, setSourceError] = useState(false);
  const [fields, setFields] = useState(initial?.fields ?? []);
  const [selected, setSelected] = useState(initial?.fields[0]?.id);
  const [tool, setTool] = useState<ArtworkEditorTool>();
  const [sizeBaseline, setSizeBaseline] = useState<CreativeUploadField>();
  const [canvasSpace, setCanvasSpace] = useState<{ width: number; height: number }>();
  const [editingCanvasHeight, setEditingCanvasHeight] = useState<number>();
  const [target, setTarget] = useState<number>();
  const [drawing, setDrawing] = useState(false);
  const [preview, setPreview] = useState(initial);
  const [draggedId, setDraggedId] = useState<number>();
  const [adjustingStyle, setAdjustingStyle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const stylePreview = useArtworkStylePreview(adjustingStyle);
  const dragPreview = useSharedValue<DragPreview | null>(null);
  const drawingPreview = useSharedValue<Region>({ x: 0, y: 0, width: 0, height: 0 });
  const drawingStyle = useAnimatedStyle(() => {
    const box = drawingPreview.get();
    return {
      left: `${box.x}%` as const, top: `${box.y}%` as const,
      width: `${box.width}%` as const, height: `${box.height}%` as const,
    };
  });
  useEffect(() => {
    if (draggedId === undefined) dragPreview.set(null);
  }, [draggedId, dragPreview]);
  const start = useRef<Point | null>(null);
  const drag = useRef<FieldDrag | null>(null);
  const canvasScroll = useRef<ScrollView>(null);
  const saving = useRef(false);
  const nextId = useRef(Math.max(0, ...fields.map((field) => field.id)) + 1);
  const current = fields.find((field) => field.id === selected);
  const selectedSizeBaseline = sizeBaseline && sizeBaseline.id === selected ? sizeBaseline : current;
  const neighbours = current ? fields.filter(({ id }) => id !== selected)
    .map(({ x, y, width, height }) => ({ x, y, width, height })) : [];
  const ratio = dimensions ? dimensions.width / dimensions.height : null;
  const viewportHeight = canvasSpace?.height ?? screenHeight * 0.55;
  const width = Math.max(1, Math.min(540, canvasSpace?.width ?? screenWidth - 32,
    ratio ? (editingCanvasHeight ?? viewportHeight) * ratio : Infinity));
  const height = ratio ? width / ratio : 150;
  const editingFieldCenter = current && tool === 'text' ? current.y + current.height / 2 : undefined;
  useEffect(() => {
    if (editingFieldCenter !== undefined && height > viewportHeight) {
      const y = clamp(editingFieldCenter * height / 100 - viewportHeight / 2, 0, height - viewportHeight);
      canvasScroll.current?.scrollTo({ y, animated: false });
    }
  }, [editingFieldCenter, height, viewportHeight]);
  useEffect(() => {
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      setEditingCanvasHeight(undefined);
      setTool((current) => current === 'text' ? undefined : current);
    });
    return () => hide.remove();
  }, []);
  const artworkImage = useMemo(() => (
    <Image source={{ uri: imageUri }} accessibilityLabel="صورة التصميم الأصلية" style={StyleSheet.absoluteFill}
      contentFit="contain" transition={0}
      onLoad={({ source }) => {
        const { width, height } = source;
        if (width > 0 && height > 0) {
          setDimensions((previous) => previous?.width === width && previous.height === height ? previous : { width, height });
          setSourceError(false);
        }
      }}
      onError={() => setSourceError(true)} />
  ), [imageUri]);
  const shortSide = dimensions ? Math.min(dimensions.width, dimensions.height) : 100;
  const interactionLocked = busy;
  const complete = fields.every((field) => field.label.trim() && field.text.trim() && /^#[a-f\d]{6}$/i.test(field.color));
  const canSave = !interactionLocked && target === undefined && draggedId === undefined && !adjustingStyle
    && (!fields.length || Boolean(dimensions && !sourceError && complete));

  const changeFields = (updated: CreativeUploadField[]) => {
    setFields(updated);
    setPreview(undefined);
    setError(undefined);
  };

  const update = (values: Partial<CreativeUploadField>) => {
    changeFields(fields.map((item) => item.id === selected ? { ...item, ...values } : item));
  };

  const updateFontSize = (fontSize: number) => {
    if (!selectedSizeBaseline) return;
    setSizeBaseline(selectedSizeBaseline);
    update({ ...growArtworkField(selectedSizeBaseline, fontSize, neighbours), fontSize });
  };

  const point = ({ nativeEvent }: GestureResponderEvent): Point => ({
    x: clamp(nativeEvent.locationX / width * 100, 0, 100),
    y: clamp(nativeEvent.locationY / height * 100, 0, 100),
  });

  const region = (origin: Point, end: Point): Region => ({
    x: Math.min(origin.x, end.x), y: Math.min(origin.y, end.y),
    width: Math.abs(end.x - origin.x), height: Math.abs(end.y - origin.y),
  });

  const stopDrawing = () => { start.current = null; setDrawing(false); };
  const selectTool = (next?: ArtworkEditorTool) => {
    if (next === 'text') {
      setEditingCanvasHeight((previous) => previous ?? height);
    } else if (tool === 'text') {
      if (!Keyboard.isVisible()) setEditingCanvasHeight(undefined);
      Keyboard.dismiss();
    }
    setAdjustingStyle(false);
    setSizeBaseline(next === 'size' ? current : undefined);
    setTool(next);
  };

  const editField = (field: CreativeUploadField) => {
    setSelected(field.id);
    selectTool('text');
  };

  const addField = () => {
    if (!dimensions || fields.length >= maxFields || interactionLocked) return;
    const id = nextId.current++;
    changeFields([...fields, {
      ...defaultFieldRegion, id, label: `حقل ${id}`, text: '', fontFamily: 'tajawal',
      fontSize: clamp(defaultFieldRegion.height * dimensions.height / shortSide * 0.32, 100 / shortSide, 100),
      alignment: 'center', bold: false, color: '#ffffff',
    }]);
    selectTool();
    setSelected(id);
  };

  const beginPlacement = (field: number) => {
    selectTool();
    setTarget(field);
  };

  const placeField = (event: GestureResponderEvent) => {
    if (!start.current || !current || target === undefined) return;
    const origin = start.current;
    const dragged = region(origin, point(event));
    const size = current;
    const box = dragged.width >= 1 && dragged.height >= 1 ? dragged : {
      x: clamp(origin.x - size.width / 2, 0, 100 - size.width), y: clamp(origin.y - size.height / 2, 0, 100 - size.height),
      width: size.width, height: size.height,
    };
    changeFields(fields.map((field) => field.id === target ? { ...field, ...box } : field));
    stopDrawing();
    setTarget(undefined);
  };

  const save = async () => {
    if (!canSave || saving.current) return;
    Keyboard.dismiss();
    if (preview || !fields.length) return onApply(fields.length ? preview : undefined);
    saving.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await renderPreview(fields);
      onApply({ ...result, fields });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذّر تجهيز التصميم للحفظ.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const moveField = (event: GestureResponderEvent) => {
    const gesture = drag.current;
    if (!gesture) return;
    const { field, origin, resize, stageWidth, stageHeight } = gesture;
    const offsetX = event.nativeEvent.pageX - origin.x;
    const offsetY = event.nativeEvent.pageY - origin.y;
    if (gesture.region === field && Math.hypot(offsetX, offsetY) < 4) return;
    const dx = offsetX / stageWidth * 100;
    const dy = offsetY / stageHeight * 100;
    gesture.region = resize ? {
      x: field.x, y: field.y,
      width: clamp(field.width + dx, 1, 100 - field.x),
      height: clamp(field.height + dy, 1, 100 - field.y),
    } : {
      x: clamp(field.x + dx, 0, 100 - field.width), y: clamp(field.y + dy, 0, 100 - field.height),
      width: field.width, height: field.height,
    };
    dragPreview.set({ id: field.id, region: gesture.region });
  };

  const dragHandlers = (field: CreativeUploadField, resize = false) => ({
    onStartShouldSetResponder: () => target === undefined && !interactionLocked && (tool !== 'text' || selected !== field.id),
    onResponderGrant: ({ nativeEvent }: GestureResponderEvent) => {
      drag.current = {
        field, origin: { x: nativeEvent.pageX, y: nativeEvent.pageY },
        resize, region: field, stageWidth: width, stageHeight: height,
      };
      setDraggedId(field.id);
    },
    onResponderMove: moveField,
    onResponderRelease: () => {
      const gesture = drag.current;
      if (gesture && gesture.region !== field) {
        changeFields(fields.map((item) => item.id === field.id ? { ...item, ...gesture.region } : item));
        setSizeBaseline(undefined);
        if (tool === 'text') selectTool();
      } else if (gesture && !resize) editField(field);
      drag.current = null;
      setSelected(field.id);
      setDraggedId(undefined);
    },
    onResponderTerminationRequest: () => false,
    onResponderTerminate: () => { drag.current = null; setDraggedId(undefined); },
  });

  const showSelectionActions = current && target === undefined && !tool;
  const topOfField = current ? current.y * height / 100 : 0;
  const bottomOfField = current ? (current.y + current.height) * height / 100 : 0;
  const selectionToolbarTop = topOfField >= selectionToolbarHeight + 8
    ? topOfField - selectionToolbarHeight - 6
    : bottomOfField + selectionToolbarHeight + 8 <= height ? bottomOfField + 6 : undefined;
  const selectionToolbarInCanvas = width >= selectionToolbarWidth + 12 && selectionToolbarTop !== undefined;
  const selectionActions = showSelectionActions && draggedId === undefined ? (
    <View style={[
      styles.selectionActions,
      { borderColor: palette.border, backgroundColor: palette.surface },
      selectionToolbarInCanvas && {
        position: 'absolute', top: selectionToolbarTop,
        left: clamp((current.x + current.width / 2) * width / 100 - selectionToolbarWidth / 2, 6, width - selectionToolbarWidth - 6),
      },
    ]}>
      <Pressable accessibilityRole="button" accessibilityLabel="تغيير الموضع"
        disabled={interactionLocked || sourceError} onPress={() => beginPlacement(current.id)} style={styles.selectionAction}>
        <Ionicons name="move-outline" size={19} color={palette.text} />
        <ThemedText style={[styles.actionText, { color: palette.text }]}>تحريك</ThemedText>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="حذف الحقل"
        disabled={interactionLocked} onPress={() => {
          const remaining = fields.filter((field) => field.id !== current.id);
          changeFields(remaining);
          setSelected(remaining[0]?.id);
        }} style={styles.selectionAction}>
        <Ionicons name="trash-outline" size={19} color={palette.dangerText} />
        <ThemedText style={[styles.actionText, { color: palette.dangerText }]}>حذف</ThemedText>
      </Pressable>
    </View>
  ) : null;

  return (
    <Modal visible animationType="slide" onRequestClose={() => {
      if (isImageOpen) closeImage();
      else if (tool) selectTool();
      else if (!saving.current) onClose();
    }}>
      <KeyboardAvoidingView
        testID="creative-upload-editor"
        style={[styles.page, { backgroundColor: palette.bgGradient[0], paddingTop: Math.max(10, insets.top) }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ArtworkEditorHeader saveLabel="حفظ المتغيّرات" palette={palette}
          disabled={!canSave} saving={busy} onClose={onClose} onSave={() => void save()} />
        <View style={[styles.workspace, { backgroundColor: palette.surfaceAlt }]}>
          <View style={styles.workspaceActions}>
            {target === undefined
              ? <FieldChip label="إضافة حقل" palette={palette} onPress={addField}
                  disabled={!dimensions || sourceError || fields.length >= maxFields || interactionLocked} />
              : <FieldChip label="إلغاء التحديد" palette={palette} active
                  onPress={() => { setDrawing(false); setTarget(undefined); }} />}
            {(fields.length > 1 || (fields.length === 1 && !current)) && target === undefined ? (
              <ScrollView horizontal keyboardShouldPersistTaps="handled" style={styles.fieldList}
                contentContainerStyle={styles.fieldListContent} showsHorizontalScrollIndicator={false}>
                {fields.map((field, index) => (
                  <FieldChip key={field.id} label={field.label || `حقل ${index + 1}`} palette={palette}
                    active={selected === field.id} disabled={interactionLocked} onPress={() => editField(field)} />
                ))}
              </ScrollView>
            ) : null}
          </View>
          {target !== undefined ? (
            <ThemedText accessibilityLiveRegion="polite" style={[styles.text, { color: palette.primary }]}>
              اضغط على الموقع أو اسحب لتحديد مساحة الحقل.
            </ThemedText>
          ) : null}
          <ScrollView ref={canvasScroll} testID="creative-upload-viewport" style={styles.canvas}
            contentContainerStyle={styles.canvasContent} scrollEnabled={editingCanvasHeight !== undefined && height > viewportHeight}
            keyboardShouldPersistTaps="always" removeClippedSubviews={false}
            onLayout={({ nativeEvent }) => {
              const { width, height } = nativeEvent.layout;
              setCanvasSpace((previous) => previous?.width === width && previous.height === height ? previous : { width, height });
            }}>
            <View
              testID="creative-upload-stage"
              style={[styles.stage, { width, height, backgroundColor: palette.surface, borderColor: palette.border }]}
              onStartShouldSetResponder={() => target !== undefined}
              onResponderGrant={(event) => {
                start.current = point(event);
                drawingPreview.set(region(start.current, start.current));
                setDrawing(true);
              }}
              onResponderMove={(event) => {
                if (start.current && target !== undefined) drawingPreview.set(region(start.current, point(event)));
              }}
              onResponderRelease={placeField}
              onResponderTerminationRequest={() => false}
              onResponderTerminate={stopDrawing}>
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {artworkImage}
                {(!dimensions && !sourceError) || interactionLocked ? (
                  <ActivityIndicator color={palette.primary} style={styles.loader} />
                ) : null}
              </View>
              {current && target === undefined && !interactionLocked ? (
                <Pressable testID="creative-upload-background" accessible={false} style={StyleSheet.absoluteFill} onPress={() => {
                  selectTool();
                  if (tool !== 'text') setSelected(undefined);
                }} />
              ) : null}
              {dimensions ? <View pointerEvents={target === undefined ? 'box-none' : 'none'} style={StyleSheet.absoluteFill}>
                {fields.filter((field) => !drawing || field.id !== target).map((field) => {
                  const active = field.id === (draggedId ?? selected);
                  const editing = field.id === selected && tool === 'text';
                  return (
                    <MovingField
                      key={field.id}
                      field={field}
                      preview={dragPreview}
                      stylePreview={field.id === selected ? stylePreview : undefined}
                      sizeBaseline={field.id === selected && tool === 'size' ? selectedSizeBaseline : undefined}
                      neighbours={field.id === selected && tool === 'size' ? neighbours : undefined}
                      canvasWidth={width}
                      canvasHeight={height}
                      textInput={editing ? {
                        accent: palette.primary, editable: !interactionLocked, onChangeText: (text) => update({ text }),
                      } : undefined}
                      testID={`creative-upload-field-${field.id}`}
                      accessible={!editing}
                      accessibilityRole={editing ? undefined : 'button'}
                      accessibilityLabel={editing ? undefined : `تحديد ${field.label || 'حقل كتابة'}`}
                      accessibilityState={editing ? undefined : { selected: active }}
                      onAccessibilityTap={editing ? undefined : () => editField(field)}
                      {...dragHandlers(field)}
                      style={[styles.marker, active && styles.selectedMarker, { borderColor: active ? palette.primary : 'transparent' }]}>
                      {active && target === undefined && !editing ? (
                        <View
                          {...dragHandlers(field, true)}
                          testID={`creative-upload-resize-${field.id}`}
                          style={styles.resizeHandle}>
                          <View pointerEvents="none" style={[styles.resizeDot, { backgroundColor: palette.primary }]} />
                        </View>
                      ) : null}
                    </MovingField>
                  );
                })}
                {drawing ? (
                  <Animated.View
                    style={[
                      styles.marker,
                      {
                        borderColor: palette.primary,
                        backgroundColor: `${palette.primary}33`,
                      },
                      drawingStyle,
                    ]}
                  />
                ) : null}
              </View> : null}
              {target === undefined && draggedId === undefined ? (
                <InvitationImageExpandButton label="تكبير صورة التصميم" disabled={sourceError || interactionLocked} onPress={() => {
                  if (tool === 'text') selectTool();
                  openImage({ uri: preview?.design ?? imageUri, title: 'صورة التصميم' });
                }} />
              ) : null}
              {selectionToolbarInCanvas ? selectionActions : null}
            </View>
          </ScrollView>
          {!selectionToolbarInCanvas && showSelectionActions ? (
            selectionActions ?? <View style={{ height: selectionToolbarHeight }} />
          ) : null}
          {sourceError || error ? (
            <ThemedText accessibilityLiveRegion="polite" style={[styles.text, { color: palette.dangerText }]}>
              {error || 'تعذّر فتح صورة التصميم.'}
            </ThemedText>
          ) : null}
        </View>
        {tool !== 'text' && <ArtworkEditorDock
          tools={uploadTools}
          active={current && target === undefined ? tool : undefined}
          palette={palette}
          bottomInset={insets.bottom}
          disabled={!current || !dimensions || sourceError || target !== undefined || interactionLocked}
          scrollEnabled={!adjustingStyle}
          onSelect={selectTool}>
          {current && tool === 'font' ? (
            <View style={styles.row}>
              {fonts.map(([fontFamily, label]) => (
                <FieldChip key={fontFamily} label={label} palette={palette} active={current.fontFamily === fontFamily}
                  disabled={interactionLocked} onPress={() => update({ fontFamily })} />
              ))}
            </View>
          ) : null}
          {current && tool === 'size' ? (
            <ArtworkFontSizeControl
              key={`size-${current.id}`}
              pixels={Math.max(1, Math.round(current.fontSize * shortSide / 100))}
              maximum={shortSide}
              palette={palette}
              disabled={busy}
              onChange={(pixels) => updateFontSize(pixels / shortSide * 100)}
              onPreview={(pixels) => stylePreview.set({ fontSize: pixels / shortSide * 100 })}
              onSlidingChange={setAdjustingStyle}
            />
          ) : null}
          {current && tool === 'format' ? (
            <View style={styles.row}>
              <FieldChip label="عريض" palette={palette} active={current.bold} disabled={interactionLocked}
                onPress={() => update({ bold: !current.bold })} />
              {alignments.map(([alignment, label]) => (
                <FieldChip key={alignment} label={label} palette={palette} active={current.alignment === alignment}
                  disabled={interactionLocked} onPress={() => update({ alignment })} />
              ))}
            </View>
          ) : null}
          {current && tool === 'color' ? (
            <CreativeColorPicker
              key={`color-${current.id}`}
              color={current.color}
              colors={colors}
              disabled={interactionLocked}
              onChange={(color) => update({ color })}
              onPreview={(color) => stylePreview.set({ color })}
              onInteractionChange={setAdjustingStyle}
            />
          ) : null}
        </ArtworkEditorDock>}
      </KeyboardAvoidingView>
      {imageViewer}
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, direction: 'rtl' },
  workspace: { flex: 1, minHeight: 0, paddingHorizontal: 16, paddingVertical: 8, gap: 6 },
  workspaceActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldList: { flex: 1 },
  fieldListContent: { gap: 6 },
  text: { fontFamily: 'Tajawal-Medium', fontSize: 14, lineHeight: 21, textAlign: arabicTextAlign, writingDirection: 'rtl' },
  label: { fontFamily: 'Tajawal-Bold', fontSize: 14, lineHeight: 21, textAlign: arabicTextAlign, writingDirection: 'rtl' },
  canvas: { flex: 1, minHeight: 0 },
  canvasContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  stage: { alignSelf: 'center', position: 'relative', overflow: 'hidden', borderRadius: 14, borderWidth: 1, direction: 'ltr' },
  loader: { flex: 1 },
  marker: { position: 'absolute', borderWidth: 1.5 },
  selectedMarker: { zIndex: 1 },
  fieldPreview: { ...StyleSheet.absoluteFill, overflow: 'hidden', justifyContent: 'center' },
  resizeHandle: { position: 'absolute', right: 0, bottom: 0, width: 24, height: 24, alignItems: 'flex-end', justifyContent: 'flex-end' },
  resizeDot: { width: 15, height: 15, borderRadius: 4, borderWidth: 2, borderColor: '#fff' },
  selectionActions: { alignSelf: 'center', width: selectionToolbarWidth, minHeight: selectionToolbarHeight, flexDirection: 'row', gap: 4, borderWidth: 1, borderRadius: 15, paddingHorizontal: 4 },
  selectionAction: { flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  actionText: { fontFamily: 'Tajawal-Bold', fontSize: 13, lineHeight: 19 },
  row: { direction: 'rtl', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { minHeight: 42, borderWidth: 1, borderRadius: 14, paddingHorizontal: 13, justifyContent: 'center' },
  inlineText: { width: '100%', maxHeight: '100%', padding: 0, textAlignVertical: 'center' },
});
