import { InvitationGradientButton } from '@/components/invitations/InvitationPrimitives';
import { cardShadowStyle, getInvitationLoadingFill, getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import { ImageViewerModal, type ViewerImage } from '@/components/ui/zoomable-image';
import { creativePreviewImage, type CreativeTemplate } from '@/lib/api/invitations';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View, useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

interface CreativePickerModalProps {
  visible: boolean;
  onClose: () => void;
  invitationTypeName?: string;
  loading: boolean;
  creatives: CreativeTemplate[];
  tempCreativeId: number | null;
  onSelect: (id: number | null) => void;
  onConfirm: () => void;
}

const LOADING_TILES: CreativeTemplate[] = Array.from({ length: 8 }, (_, index) => ({ id: -index - 1 }));

export function CreativePickerModal({
  visible,
  onClose,
  invitationTypeName,
  loading,
  creatives,
  tempCreativeId,
  onSelect,
  onConfirm,
}: CreativePickerModalProps) {
  const palette = getInvitationPalette(useColorScheme() === 'dark');
  const loadingFill = getInvitationLoadingFill(palette);
  const tiles = loading ? LOADING_TILES.map((placeholder, index) => creatives[index] ?? placeholder) : creatives;
  const [preview, setPreview] = useState<ViewerImage | null>(null);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const closePreview = () => setPreview(null);

  useEffect(() => {
    if (!visible) {
      setPreview(null);
      setFailedImages([]);
    }
  }, [visible]);

  return (
    <Modal visible={visible} presentationStyle="fullScreen" animationType="slide"
      onRequestClose={preview ? closePreview : onClose}>
      <SafeAreaProvider style={[styles.page, { backgroundColor: palette.surface }]}>
        <SafeAreaView
          style={styles.screen}
          pointerEvents={preview ? 'none' : 'auto'}
          accessibilityElementsHidden={Boolean(preview)}
          importantForAccessibility={preview ? 'no-hide-descendants' : 'auto'}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <ThemedText accessibilityRole="header" style={[styles.title, { color: palette.text }]}>
                قوالب الصور
              </ThemedText>
              {invitationTypeName ? (
                <ThemedText style={[styles.subtitle, { color: palette.textSecondary }]}>
                  صور {invitationTypeName} المعتمدة
                </ThemedText>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق قوالب الصور"
              onPress={onClose}
              style={[styles.close, { backgroundColor: palette.surfaceAlt }]}>
              <Ionicons name="close" size={22} color={palette.text} />
            </Pressable>
          </View>

          <LinearGradient colors={palette.bgGradient} style={styles.body}>
            {!loading && creatives.length === 0 ? (
              <View testID="creative-picker-empty" style={styles.centered}>
                <View style={[styles.emptyIcon, { backgroundColor: palette.surface, borderColor: palette.pillBorder }]}>
                  <Ionicons name="images-outline" size={24} color={palette.primary} />
                </View>
                <ThemedText accessibilityLiveRegion="polite" style={[styles.empty, { color: palette.textSecondary }]}>
                  لا توجد قوالب معتمدة لهذا النوع من الدعوات.
                </ThemedText>
              </View>
            ) : (
              <FlatList
                accessible={loading}
                accessibilityLabel={loading ? 'جارٍ تحميل قوالب الصور' : undefined}
                accessibilityState={loading ? { busy: true } : undefined}
                style={styles.list}
                contentContainerStyle={styles.grid}
                columnWrapperStyle={styles.columns}
                data={tiles}
                extraData={tempCreativeId}
                numColumns={2}
                keyExtractor={(creative) => String(creative.id)}
                showsVerticalScrollIndicator={false}
                renderItem={({ item: creative }) => {
                  const name = creative.name || 'قالب صورة';
                  if (loading) {
                    return (
                      <View
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                        style={[styles.tile, { backgroundColor: loadingFill, borderColor: loadingFill }]}>
                        <View style={styles.hiddenTileContent}>
                          <View style={styles.imageFrame} />
                          <ThemedText style={styles.name} numberOfLines={2}>{name}</ThemedText>
                        </View>
                      </View>
                    );
                  }

                  const selected = tempCreativeId === creative.id;
                  const image = creativePreviewImage(creative, failedImages);

                  return (
                    <View style={[styles.tile, cardShadowStyle(palette), {
                      backgroundColor: palette.surface,
                      borderColor: selected ? palette.primary : palette.border,
                    }]}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={name}
                        accessibilityState={{ selected }}
                        onPress={() => onSelect(selected ? null : creative.id)}
                        style={({ pressed }) => pressed && styles.pressed}>
                        <View style={[styles.imageFrame, { backgroundColor: palette.surfaceAlt }]}>
                          {image ? (
                            <Image
                              source={image}
                              style={StyleSheet.absoluteFill}
                              contentFit="contain"
                              onError={() => setFailedImages((previous) => previous.includes(image.uri) ? previous : [...previous, image.uri])}
                            />
                          ) : (
                            <Ionicons name="image-outline" size={30} color={palette.muted} />
                          )}
                          {selected && (
                            <View style={[styles.badge, styles.selected, { backgroundColor: palette.primary }]}>
                              <Ionicons name="checkmark" size={17} color="#fff" />
                            </View>
                          )}
                        </View>
                        <ThemedText style={[styles.name, { color: palette.text }]} numberOfLines={2}>
                          {name}
                        </ThemedText>
                      </Pressable>
                      {image && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`تكبير ${name}`}
                          hitSlop={5}
                          style={[styles.badge, styles.expand]}
                          onPress={() => setPreview({ ...image, title: name })}>
                          <Ionicons name="expand-outline" size={15} color="#fff" />
                        </Pressable>
                      )}
                    </View>
                  );
                }}
              />
            )}

            {!loading && creatives.length > 0 && (
              <View style={[styles.hint, { backgroundColor: palette.surfaceSoft, borderColor: palette.pillBorder }]}>
                <Ionicons name="sparkles-outline" size={17} color={palette.pillText} />
                <ThemedText style={[styles.hintText, { color: palette.pillText }]}>
                  يمكنك تكبير صورة القالب قبل تأكيد الاختيار
                </ThemedText>
              </View>
            )}
          </LinearGradient>

          <View style={[styles.footer, { borderColor: palette.border }]}>
            <Pressable
              accessibilityRole="button"
              onPress={onClose}
              style={[styles.cancel, { borderColor: palette.border, backgroundColor: palette.surface }]}>
              <ThemedText style={[styles.cancelText, { color: palette.pillText }]}>إلغاء</ThemedText>
            </Pressable>
            <InvitationGradientButton
              label={tempCreativeId !== null ? 'تأكيد الاختيار' : 'متابعة بدون قالب'}
              icon={tempCreativeId !== null ? 'checkmark' : undefined}
              disabled={loading}
              onPress={onConfirm}
              palette={palette}
              style={styles.confirm}
            />
          </View>
        </SafeAreaView>

        {preview && (
          <View style={[StyleSheet.absoluteFill, styles.viewer]} accessibilityViewIsModal>
            <ImageViewerModal visible embedded images={[preview]} showDownload={false} onClose={closePreview} />
          </View>
        )}
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  screen: { flex: 1, direction: 'rtl' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingTop: 12, paddingBottom: 14, gap: 12,
  },
  headerText: { flex: 1, gap: 2 },
  title: { fontFamily: 'Tajawal-Bold', fontSize: 22, lineHeight: 28 },
  subtitle: { fontFamily: 'Tajawal-Medium', fontSize: 13, lineHeight: 19 },
  close: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 },
  emptyIcon: { width: 48, height: 48, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  list: { flex: 1, width: '100%', maxWidth: 680, alignSelf: 'center' },
  grid: { padding: 14, gap: 12, flexGrow: 1 },
  columns: { flexDirection: 'row', justifyContent: 'space-between' },
  tile: { width: '48.6%', borderWidth: 1, borderRadius: 22, padding: 7, position: 'relative' },
  hiddenTileContent: { opacity: 0 },
  pressed: { opacity: 0.86 },
  imageFrame: { aspectRatio: 0.92, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: 'Tajawal-Bold', fontSize: 15, lineHeight: 21, textAlign: 'center', marginVertical: 7 },
  badge: {
    position: 'absolute', width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  selected: { top: 8, end: 8 },
  expand: { top: 15, start: 15, backgroundColor: 'rgba(15, 36, 28, 0.76)' },
  empty: { fontFamily: 'Tajawal-Medium', fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 300 },
  hint: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12,
    marginHorizontal: 14, marginBottom: 12,
  },
  hintText: { flexShrink: 1, fontFamily: 'Tajawal-Bold', fontSize: 13, textAlign: 'center' },
  footer: { flexDirection: 'row', alignItems: 'stretch', borderTopWidth: 1, padding: 14, gap: 10 },
  cancel: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, justifyContent: 'center' },
  cancelText: { fontFamily: 'Tajawal-Bold', fontSize: 15 },
  confirm: { flex: 1 },
  viewer: { zIndex: 1 },
});
