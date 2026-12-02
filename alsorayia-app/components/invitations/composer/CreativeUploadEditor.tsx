import { InvitationImageExpandButton, useInvitationImagePreview } from '@/components/invitations/InvitationImagePreview';
import { getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import type { ThemeColors } from '@/constants/theme';
import type { CreativeTextStyle, CreativeUploadField, CreativeUploadOverlay } from '@/lib/api/invitations';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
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
  useColorScheme,
  View,
  type GestureResponderEvent,
  type ViewProps,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtworkCanvasInput, ArtworkCanvasText, useArtworkStylePreview } from './ArtworkCanvasText';
import { ArtworkEditorDock, ArtworkEditorHeader, ArtworkFieldChip, ArtworkTypographyOptions, artworkEditorTools, type ArtworkEditorTool } from './ArtworkEditorDock';
import { ArtworkFontSizeControl } from './ArtworkFontSizeControl';
import { CreativeColorPicker } from './CreativeColorPicker';
import { growArtworkField, type ArtworkRegion } from './artworkFieldSize';
import { useArtworkCanvasViewport } from './useArtworkCanvasViewport';

type Region = ArtworkRegion;
type Point = Pick<Region, 'x' | 'y'>;
type FieldDrag = { field: CreativeUploadField; origin: Point; resize: boolean; region: Region; stageWidth: number; stageHeight: number };
type DragPreview = { id: number; region: Region };
type Preview = { design: string; proof: string };
type EditorOverlay = CreativeUploadOverlay & { id: number };
type OverlayPosition = Pick<EditorOverlay, 'id' | 'x' | 'y' | 'size'>;
type OverlayDrag = {
  position: EditorOverlay;
  draft: EditorOverlay;
  origin: Point;
  resize: boolean;
  width: number;
  height: number;
};
export type PreparedCreativeUpload = Preview & { fields: CreativeUploadField[]; overlays?: EditorOverlay[] };

const maxFields = 12;
const maxImages = 6;
const defaultFieldRegion = { x: 32, y: 44, width: 36, height: 12 };
const selectionToolbarWidth = 166;
const selectionToolbarHeight = 44;
// Android aligns its native paragraph to the start of the explicit RTL direction.
const arabicTextAlign = Platform.OS === 'android' ? 'auto' : 'right';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function moveOverlay({ position, resize, width, height }: Pick<OverlayDrag, 'position' | 'resize' | 'width' | 'height'>, dx: number, dy: number): EditorOverlay {
  const shortSide = Math.min(width, height);
  const side = shortSide * position.size / 100;
  const left = (width - side) * position.x / 100;
  const top = (height - side) * position.y / 100;
  const size = resize
    ? clamp(side + (dx + dy) / 2, shortSide * .05, Math.min(shortSide, width - left, height - top))
    : side;
  const availableX = width - size;
  const availableY = height - size;
  return {
    ...position,
    x: availableX > 0 ? clamp((left + (resize ? 0 : dx)) / availableX * 100, 0, 100) : position.x,
    y: availableY > 0 ? clamp((top + (resize ? 0 : dy)) / availableY * 100, 0, 100) : position.y,
    size: clamp(size / shortSide * 100, 5, 100),
  };
}

function MovingOverlay({ overlay, preview, width, height, style, children, ...props }: ViewProps & {
  overlay: EditorOverlay;
  preview: SharedValue<OverlayPosition | null>;
  width: number;
  height: number;
}) {
  const { id, x, y, size } = overlay;
  const positionStyle = useAnimatedStyle(() => {
    const live = preview.get();
    const position = live?.id === id ? live : { x, y, size };
    const side = Math.min(width, height) * position.size / 100;
    return {
      width: side, height: side,
      left: (width - side) * position.x / 100,
      top: (height - side) * position.y / 100,
    };
  });
  return <Animated.View {...props} style={[styles.overlayMarker, positionStyle, style]}>{children}</Animated.View>;
}

function MovingField({ field, preview, stylePreview, sizeBaseline, neighbours, canvasWidth, canvasHeight, textInput, style, children, ...props }: ViewProps & {
  field: CreativeUploadField;
  preview: SharedValue<DragPreview | null>;
  stylePreview?: SharedValue<CreativeTextStyle | null>;
  sizeBaseline?: CreativeUploadField;
  neighbours?: readonly Region[];
  canvasWidth: number;
  canvasHeight: number;
  textInput?: { accent: string; onChangeText: (text: string) => void; editable: boolean };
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
          <ArtworkCanvasInput {...textInput} field={field} text={field.text} color={field.color} fontSize={shortSide * fontSize / 100} />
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
  renderPreview: (fields: CreativeUploadField[], overlays?: EditorOverlay[]) => Promise<Preview>;
}

export function CreativeUploadEditor({ imageUri, initial, colors, onClose, onApply, renderPreview }: Props) {
  const insets = useSafeAreaInsets();
  const { openImage, closeImage, isImageOpen, imageViewer } = useInvitationImagePreview(true);
  const isDark = useColorScheme() === 'dark';
  const palette = getInvitationPalette(isDark);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>();
  const [sourceError, setSourceError] = useState(false);
  const [fields, setFields] = useState(initial?.fields ?? []);
  const [overlays, setOverlays] = useState(initial?.overlays ?? []);
  const [selectedOverlay, setSelectedOverlay] = useState<number>();
  const [pickingImage, setPickingImage] = useState(false);
  const [draggingOverlay, setDraggingOverlay] = useState(false);
  const [selected, setSelected] = useState<number>();
  const [tool, setTool] = useState<ArtworkEditorTool>();
  const [sizeBaseline, setSizeBaseline] = useState<CreativeUploadField>();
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
  const overlayDrag = useRef<OverlayDrag | null>(null);
  const overlayPreview = useSharedValue<OverlayPosition | null>(null);
  const dragFrame = useRef<number | null>(null);
  useEffect(() => () => {
    if (dragFrame.current !== null) cancelAnimationFrame(dragFrame.current);
  }, []);
  const saving = useRef(false);
  const nextId = useRef(Math.max(0, ...fields.map((field) => field.id)) + 1);
  const nextOverlayId = useRef(Math.max(0, ...overlays.map((overlay) => overlay.id)) + 1);
  const current = fields.find((field) => field.id === selected);
  const currentOverlay = overlays.find((overlay) => overlay.id === selectedOverlay);
  const selectedSizeBaseline = sizeBaseline && sizeBaseline.id === selected ? sizeBaseline : current;
  const neighbours = current ? fields.filter(({ id }) => id !== selected)
    .map(({ x, y, width, height }) => ({ x, y, width, height })) : [];
  const editingFieldCenter = current && tool === 'text' ? current.y + current.height / 2 : undefined;
  const { width, height, scrollRef, scrollEnabled, onLayout, holdScale, releaseScale } = useArtworkCanvasViewport(dimensions, editingFieldCenter);
  useEffect(() => {
    if (!draggingOverlay) overlayPreview.set(null);
  }, [draggingOverlay, overlayPreview]);
  useEffect(() => {
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      releaseScale();
      setTool((current) => current === 'text' ? undefined : current);
    });
    return () => hide.remove();
  }, [releaseScale]);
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
  const interactionLocked = busy || pickingImage;
  const canSave = !interactionLocked && target === undefined && draggedId === undefined && !draggingOverlay && !adjustingStyle
    && ((!fields.length && !overlays.length) || Boolean(dimensions && !sourceError));

  const changeOverlays = (updated: EditorOverlay[]) => {
    setOverlays(updated);
    setPreview(undefined);
    setError(undefined);
  };
  const changeOverlay = (updated: EditorOverlay) =>
    changeOverlays(overlays.map((overlay) => overlay.id === updated.id ? updated : overlay));

  const chooseOverlay = async (replacement?: EditorOverlay) => {
    if ((!replacement && overlays.length >= maxImages) || interactionLocked || overlayDrag.current) return;
    setPickingImage(true);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9 });
      if (picked.canceled || !picked.assets[0]) return;
      const image = picked.assets[0];
      if ((image.mimeType && !['image/jpeg', 'image/png', 'image/webp'].includes(image.mimeType))
        || (image.fileSize ?? 0) > 4 * 1024 * 1024 || Math.max(image.width, image.height) > 4096) {
        setError('اختر صورة JPG أو PNG أو WebP حتى ٤ ميغابايت و٤٠٩٦ بكسل لكل ضلع.');
        return;
      }
      if (replacement) {
        changeOverlay({ ...replacement, image });
        selectImage(replacement.id);
      } else {
        const id = nextOverlayId.current++;
        const offset = Math.min(75, 50 + overlays.length * 5);
        changeOverlays([...overlays, { id, image, x: offset, y: offset, size: 30 }]);
        selectImage(id);
      }
    } catch {
      setError('تعذّر فتح معرض الصور.');
    } finally {
      setPickingImage(false);
    }
  };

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
      holdScale();
    } else if (tool === 'text') {
      if (!Keyboard.isVisible()) releaseScale();
      Keyboard.dismiss();
    }
    setAdjustingStyle(false);
    setSizeBaseline(next === 'size' ? current : undefined);
    setTool(next);
  };

  const selectImage = (id: number) => {
    if (tool) selectTool();
    setSelected(undefined);
    setSelectedOverlay(id);
  };

  const selectField = (id: number) => {
    if (selected !== id && tool) selectTool();
    setSelectedOverlay(undefined);
    setSelected(id);
  };

  const finishOverlayDrag = () => {
    const gesture = overlayDrag.current;
    if (!gesture) return;
    if (gesture.draft !== gesture.position) changeOverlay(gesture.draft);
    overlayDrag.current = null;
    setDraggingOverlay(false);
  };

  const overlayHandlers = (overlay: EditorOverlay, resize: boolean) => ({
    onStartShouldSetResponder: () => target === undefined && !interactionLocked && !drag.current && width > 0 && height > 0,
    onResponderGrant: ({ nativeEvent }: GestureResponderEvent) => {
      if (overlayDrag.current) return;
      overlayDrag.current = {
        position: overlay, draft: overlay, origin: { x: nativeEvent.pageX, y: nativeEvent.pageY }, resize, width, height,
      };
      selectImage(overlay.id);
      setDraggingOverlay(true);
    },
    onResponderMove: ({ nativeEvent }: GestureResponderEvent) => {
      const gesture = overlayDrag.current;
      if (!gesture) return;
      const dx = nativeEvent.pageX - gesture.origin.x;
      const dy = nativeEvent.pageY - gesture.origin.y;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
      const { id, x, y, size } = gesture.draft = moveOverlay(gesture, dx, dy);
      overlayPreview.set({ id, x, y, size });
    },
    onResponderRelease: finishOverlayDrag,
    onResponderTerminate: finishOverlayDrag,
    onResponderTerminationRequest: () => false,
  });

  const editField = (field: CreativeUploadField) => {
    selectField(field.id);
    selectTool('text');
  };

  const tapField = (field: CreativeUploadField) => {
    if (selected === field.id) editField(field);
    else selectField(field.id);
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
    selectField(id);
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
    if (!canSave || saving.current || overlayDrag.current) return;
    const incomplete = fields.find((field) => !field.text.trim());
    if (incomplete) {
      editField(incomplete);
      setError('اكتب النص داخل الحقل المحدد قبل الحفظ.');
      return;
    }
    Keyboard.dismiss();
    if (preview || (!fields.length && !overlays.length)) return onApply(preview);
    saving.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = overlays.length ? await renderPreview(fields, overlays) : await renderPreview(fields);
      onApply({ ...result, fields, ...(overlays.length ? { overlays } : {}) });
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
    if (!Number.isFinite(offsetX) || !Number.isFinite(offsetY)) return;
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
    if (dragFrame.current !== null) return;
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = null;
      const current = drag.current;
      if (current) dragPreview.set({ id: current.field.id, region: current.region });
    });
  };

  const stopDrag = () => {
    if (dragFrame.current !== null) cancelAnimationFrame(dragFrame.current);
    dragFrame.current = null;
    drag.current = null;
    setDraggedId(undefined);
  };

  const dragHandlers = (field: CreativeUploadField, resize = false) => ({
    onStartShouldSetResponder: () => target === undefined && !interactionLocked && !overlayDrag.current && (tool !== 'text' || selected !== field.id),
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
      } else if (gesture && !resize) {
        tapField(field);
      }
      if (gesture && gesture.region !== field) selectField(field.id);
      stopDrag();
    },
    onResponderTerminationRequest: () => false,
    onResponderTerminate: stopDrag,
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
          setSelected(undefined);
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
        <ArtworkEditorHeader saveLabel={overlays.length ? 'حفظ التصميم' : 'حفظ المتغيّرات'} palette={palette}
          disabled={!canSave} saving={busy} onClose={onClose} onSave={() => void save()} />
        <View style={[styles.workspace, { backgroundColor: palette.surfaceAlt }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            style={styles.actionScroll} contentContainerStyle={styles.workspaceActions}>
            {target === undefined
              ? <ArtworkFieldChip label="إضافة حقل" palette={palette} onPress={addField}
                  disabled={!dimensions || sourceError || fields.length >= maxFields || interactionLocked} />
              : <ArtworkFieldChip label="إلغاء التحديد" palette={palette} active
                  onPress={() => { setDrawing(false); setTarget(undefined); }} />}
            {target === undefined ? (
              <ArtworkFieldChip label="إضافة صورة" palette={palette}
                disabled={!dimensions || sourceError || interactionLocked || draggingOverlay || overlays.length >= maxImages}
                onPress={() => void chooseOverlay()} />
            ) : null}
            {currentOverlay && target === undefined ? (
              <>
                <ArtworkFieldChip label="استبدال الصورة" palette={palette} disabled={interactionLocked || draggingOverlay}
                  onPress={() => void chooseOverlay(currentOverlay)} />
                <ArtworkFieldChip label="إزالة الصورة المحددة" palette={palette} disabled={interactionLocked || draggingOverlay}
                  onPress={() => {
                    changeOverlays(overlays.filter((overlay) => overlay.id !== currentOverlay.id));
                    setSelectedOverlay(undefined);
                  }} />
              </>
            ) : null}
          </ScrollView>
          {target !== undefined ? (
            <ThemedText accessibilityLiveRegion="polite" style={[styles.text, { color: palette.primary }]}>
              اضغط على الموقع أو اسحب لتحديد مساحة الحقل.
            </ThemedText>
          ) : null}
          <ScrollView ref={scrollRef} testID="creative-upload-viewport" style={styles.canvas}
            contentContainerStyle={styles.canvasContent} scrollEnabled={scrollEnabled && !draggingOverlay} onLayout={onLayout}
            keyboardShouldPersistTaps="always" removeClippedSubviews={false}>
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
              {(current || currentOverlay) && target === undefined && !interactionLocked ? (
                <Pressable testID="creative-upload-background" accessible={false} style={StyleSheet.absoluteFill} onPress={() => {
                  selectTool();
                  if (tool !== 'text') {
                    setSelected(undefined);
                    setSelectedOverlay(undefined);
                  }
                }} />
              ) : null}
              {overlays.map((overlay) => (
                <MovingOverlay key={overlay.id} overlay={overlay} preview={overlayPreview} width={width} height={height} pointerEvents="none">
                  <Image source={{ uri: overlay.image.uri }} accessibilityLabel={`الصورة المضافة ${overlay.id}`} contentFit="contain"
                    style={StyleSheet.absoluteFill} />
                </MovingOverlay>
              ))}
              {overlays.map((overlay) => (
                <MovingOverlay key={overlay.id} overlay={overlay} preview={overlayPreview} width={width} height={height}
                  pointerEvents={target === undefined ? 'box-none' : 'none'}
                  style={selectedOverlay === overlay.id ? styles.selectedMarker : undefined}>
                  {selectedOverlay === overlay.id ? (
                    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.overlayOutline, { borderColor: palette.primary }]} />
                  ) : null}
                  <View testID={`creative-upload-overlay-move-${overlay.id}`} style={StyleSheet.absoluteFill}
                    accessible accessibilityLabel={`تحريك الصورة المضافة ${overlay.id}`}
                    accessibilityActions={[
                      { name: 'left', label: 'يسار' }, { name: 'right', label: 'يمين' },
                      { name: 'up', label: 'أعلى' }, { name: 'down', label: 'أسفل' },
                    ]}
                    onAccessibilityAction={({ nativeEvent }) => {
                      if (interactionLocked || overlayDrag.current || !width || !height) return;
                      const step = Math.min(width, height) / 20;
                      const action = nativeEvent.actionName;
                      selectImage(overlay.id);
                      changeOverlay(moveOverlay({ position: overlay, width, height, resize: false },
                        action === 'right' ? step : action === 'left' ? -step : 0,
                        action === 'down' ? step : action === 'up' ? -step : 0));
                    }}
                    {...overlayHandlers(overlay, false)} />
                  {selectedOverlay === overlay.id ? (
                    <View testID={`creative-upload-overlay-resize-${overlay.id}`} style={styles.resizeHandle}
                      accessible accessibilityRole="adjustable" accessibilityLabel={`تغيير حجم الصورة المضافة ${overlay.id}`}
                      accessibilityValue={{ min: 5, max: 100, now: Math.round(overlay.size) }}
                      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                      onAccessibilityAction={({ nativeEvent }) => {
                        if (interactionLocked || overlayDrag.current || !width || !height) return;
                        const step = Math.min(width, height) / 20 * (nativeEvent.actionName === 'increment' ? 1 : -1);
                        changeOverlay(moveOverlay({ position: overlay, width, height, resize: true }, step, step));
                      }}
                      {...overlayHandlers(overlay, true)}>
                      <View pointerEvents="none" style={[styles.resizeDot, { backgroundColor: palette.primary }]} />
                    </View>
                  ) : null}
                </MovingOverlay>
              ))}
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
                      onAccessibilityTap={editing ? undefined : () => tapField(field)}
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
          tools={artworkEditorTools}
          active={current && target === undefined ? tool : undefined}
          palette={palette}
          bottomInset={insets.bottom}
          disabled={!current || !dimensions || sourceError || target !== undefined || interactionLocked}
          scrollEnabled={tool !== 'color' || !adjustingStyle}
          onSelect={selectTool}>
          {current && (tool === 'font' || tool === 'format') ? (
            <ArtworkTypographyOptions tool={tool} field={current} palette={palette} disabled={interactionLocked} onChange={update} />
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
  actionScroll: { flexGrow: 0 },
  overlayMarker: { position: 'absolute' },
  overlayOutline: { borderWidth: 1 },
  text: { fontFamily: 'Tajawal-Medium', fontSize: 14, lineHeight: 21, textAlign: arabicTextAlign, writingDirection: 'rtl' },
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
});
