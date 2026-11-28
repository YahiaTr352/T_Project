import { InvitationGradientButton } from '@/components/invitations/InvitationPrimitives';
import { InvitationImageExpandButton, useInvitationImagePreview } from '@/components/invitations/InvitationImagePreview';
import type { ViewerImage } from '@/components/ui/zoomable-image';
import { getInvitationLoadingFill, getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import type { ThemeColors } from '@/constants/theme';
import { creativeArtworkSource, resolveCreativeArtworkUrl } from '@/lib/api/invitations';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface PreviewImageSource {
  id: number;
  name?: string | null;
  image_url?: string | null;
}

interface InvitationPreviewModalProps {
  visible: boolean;
  loading?: boolean;
  onClose: () => void;
  colors: ThemeColors;
  muted: string;
  cardBg: string;
  previewCard: string | null;
  previewCreative: PreviewImageSource | null;
  previewBg: PreviewImageSource | null;
  attachedImage: { uri: string } | null;
  previewText: string;
  fontFamily: string;
}

type PreviewArtworkSource = { uri: string; kind: 'generated' | 'template' | 'background' | 'attachment' };

function PreviewArtwork({
  sources,
  muted,
  successColor,
  hasMessage,
  onPreview,
  loadingFill,
}: {
  sources: PreviewArtworkSource[];
  muted: string;
  successColor: string;
  hasMessage: boolean;
  onPreview: (image: ViewerImage) => void;
  loadingFill: string;
}) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const [displayWidth, setDisplayWidth] = useState(0);
  const [dimensions, setDimensions] = useState<{ uri: string; ratio: number } | null>(null);
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const source = sources.find((item) => !failedSources.includes(item.uri));

  if (!source) {
    return sources.length > 0 ? (
      <ThemedText style={[styles.hint, { color: muted }]} accessibilityLiveRegion="polite">
        تعذّر تحميل صورة المعاينة.
      </ThemedText>
    ) : null;
  }

  const isGenerated = source.kind === 'generated';
  const imageLoading = loadedUri !== source.uri;
  const generatedHeight = displayWidth && dimensions?.uri === source.uri
    ? Math.min(300, displayWidth / dimensions.ratio)
    : 220;
  const hint = isGenerated
    ? 'هذه معاينة لصورة الدعوة المرفقة مع الرسالة.'
    : source.kind === 'template' && failedSources.length > 0
      ? 'تعذّر تحميل الصورة الناتجة. هذه صورة القالب الأصلي.'
      : source.kind === 'attachment' ? (hasMessage ? 'ستُرسل الصورة مع النص' : 'ستُرسل الصورة وحدها') : null;

  return (
    <>
      <View style={styles.artworkFrame}>
        <Image
          key={source.uri}
          accessibilityLabel="صورة معاينة الدعوة"
          source={creativeArtworkSource(source.uri)}
          style={[styles.artwork, isGenerated && { height: generatedHeight }, imageLoading && { opacity: 0 }]}
          onLayout={isGenerated ? (event) => setDisplayWidth(event.nativeEvent.layout.width) : undefined}
          onLoad={({ source: loaded }) => {
            setLoadedUri(source.uri);
            if (isGenerated && loaded.width > 0 && loaded.height > 0) {
              setDimensions({ uri: source.uri, ratio: loaded.width / loaded.height });
            }
          }}
          contentFit={source.kind === 'background' || source.kind === 'attachment' ? 'cover' : 'contain'}
          onError={() => setFailedSources((previous) => [...previous, source.uri])}
        />
        {imageLoading ? (
          <View style={[StyleSheet.absoluteFill, styles.artworkPlaceholder, { backgroundColor: loadingFill }]}
            accessible accessibilityLabel="جارٍ تحميل صورة الدعوة" accessibilityState={{ busy: true }} />
        ) : (
          <InvitationImageExpandButton label="تكبير معاينة الدعوة" onPress={() => onPreview({ ...creativeArtworkSource(source.uri), title: 'صورة الدعوة' })} />
        )}
      </View>
      {hint ? <ThemedText style={[styles.hint, { color: isGenerated ? successColor : muted }]}>{hint}</ThemedText> : null}
    </>
  );
}

export function InvitationPreviewModal({
  visible,
  loading = false,
  onClose,
  previewCard,
  previewCreative,
  previewBg,
  attachedImage,
  previewText,
  fontFamily,
}: InvitationPreviewModalProps) {
  const isDark = useColorScheme() === 'dark';
  const palette = getInvitationPalette(isDark);
  const insets = useSafeAreaInsets();
  const loadingFill = getInvitationLoadingFill(palette);
  const { openImage, closeImage, isImageOpen, imageViewer } = useInvitationImagePreview(true);

  const sources: PreviewArtworkSource[] = [];
  if (previewCard) sources.push({ uri: resolveCreativeArtworkUrl(previewCard), kind: 'generated' });
  if (previewCreative?.image_url) sources.push({ uri: resolveCreativeArtworkUrl(previewCreative.image_url), kind: 'template' });
  if (previewBg?.image_url) sources.push({ uri: resolveCreativeArtworkUrl(previewBg.image_url), kind: 'background' });
  if (attachedImage) sources.push({ uri: attachedImage.uri, kind: 'attachment' });

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={isImageOpen ? closeImage : onClose}>
      <View style={[styles.overlay, { backgroundColor: palette.overlay }]} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="إغلاق معاينة الرسالة" onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: palette.surfaceAlt, borderColor: palette.border, paddingBottom: Math.max(12, insets.bottom) }]}>
          <View style={[styles.handle, { backgroundColor: palette.borderStrong }]} />
          <View style={[styles.header, { borderBottomColor: palette.border }]}>
            <View style={styles.headerTitle}>
              <View style={[styles.headerIcon, { backgroundColor: palette.pillBg }]}>
                <Ionicons name="eye-outline" size={21} color={palette.primary} />
              </View>
              <ThemedText accessibilityRole="header" style={[styles.title, { color: palette.text }]}>معاينة الرسالة</ThemedText>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق المعاينة" onPress={onClose}
              style={[styles.close, { backgroundColor: palette.surface, borderColor: palette.border }]}>
              <Ionicons name="close" size={19} color={palette.muted} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            {loading ? (
              <View accessible accessibilityLabel="جارٍ تجهيز معاينة الرسالة" accessibilityState={{ busy: true }}>
                <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  {sources.length > 0 ? <View style={[styles.artwork, styles.artworkFrame, { backgroundColor: loadingFill }]} /> : null}
                  <View style={[styles.messageCard, styles.loadingCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                    <View style={[styles.loadingLine, { width: '70%', height: 22, backgroundColor: loadingFill }]} />
                    <View style={[styles.loadingLine, { backgroundColor: loadingFill }]} />
                    <View style={[styles.loadingLine, { width: '90%', backgroundColor: loadingFill }]} />
                    <View style={[styles.loadingLine, { width: '55%', backgroundColor: loadingFill }]} />
                  </View>
                </View>
              </View>
            ) : visible ? (
              <>
                <PreviewArtwork sources={sources} muted={palette.muted} successColor={palette.successText}
                  hasMessage={Boolean(previewText.trim())} onPreview={openImage} loadingFill={loadingFill} />
                {previewText.trim() ? (
                  <View style={[styles.messageCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                    <ThemedText style={[styles.message, { color: palette.text, fontFamily }]}>{previewText}</ThemedText>
                  </View>
                ) : null}
              </>
            ) : null}
          </ScrollView>
          <View style={[styles.footer, { borderTopColor: palette.border }]}>
            <InvitationGradientButton label="إغلاق" onPress={onClose} palette={palette} />
          </View>
        </View>
        {imageViewer}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { width: '100%', maxHeight: '92%', borderTopLeftRadius: 30, borderTopRightRadius: 30, borderWidth: 1, paddingTop: 10, overflow: 'hidden' },
  handle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 14 },
  header: { direction: 'rtl', flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  headerTitle: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerIcon: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: 'Tajawal-Bold', fontSize: 18, flexShrink: 1 },
  close: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  content: { direction: 'rtl', padding: 18 },
  artworkFrame: { marginBottom: 12 },
  artwork: { width: '100%', height: 220, borderRadius: 18 },
  artworkPlaceholder: { borderRadius: 18 },
  hint: { fontFamily: 'Tajawal-Medium', fontSize: 12, lineHeight: 19, writingDirection: 'rtl', marginBottom: 12 },
  messageCard: { borderWidth: 1, borderRadius: 20, padding: 16 },
  message: { fontSize: 17, lineHeight: 29, writingDirection: 'rtl', textAlign: 'auto' },
  loadingCard: { alignItems: 'flex-start', gap: 16, direction: 'rtl' },
  loadingLine: { width: '100%', height: 14, borderRadius: 7 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 18, paddingTop: 12 },
});
