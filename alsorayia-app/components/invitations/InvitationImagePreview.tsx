import { ImageViewerModal, type ViewerImage } from '@/components/ui/zoomable-image';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

export function useInvitationImagePreview(embedded = false) {
  const [image, openImage] = useState<ViewerImage | null>(null);
  const closeImage = () => openImage(null);
  const viewer = image ? (
    <ImageViewerModal visible embedded={embedded} images={[image]} showDownload={false} showZoomControls={false} onClose={closeImage} />
  ) : null;

  return {
    openImage,
    closeImage,
    isImageOpen: image !== null,
    imageViewer: embedded && image ? (
      <View style={[StyleSheet.absoluteFill, styles.viewer]} accessibilityViewIsModal>{viewer}</View>
    ) : viewer,
  };
}

export function InvitationImageExpandButton({ onPress, label = 'تكبير الصورة', disabled = false }: {
  onPress: () => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={8}
      onPress={(event) => { event?.stopPropagation(); onPress(); }}
      style={[styles.expand, disabled && { opacity: 0.4 }]}>
      <Ionicons name="expand-outline" size={16} color="#FFFFFF" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  viewer: { zIndex: 10 },
  expand: {
    position: 'absolute', top: 8, end: 8, width: 30, height: 30, borderRadius: 10,
    backgroundColor: 'rgba(15, 36, 28, 0.72)', alignItems: 'center', justifyContent: 'center',
  },
});
