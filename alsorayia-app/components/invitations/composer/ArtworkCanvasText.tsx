import type { CreativeTextField, CreativeTextStyle } from '@/lib/api/invitations';
import { useEffect } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';

export function useArtworkStylePreview(active: boolean) {
  const preview = useSharedValue<CreativeTextStyle | null>(null);
  useEffect(() => {
    if (!active) preview.set(null);
  }, [active, preview]);
  return preview;
}

type ArtworkTextFormat = Pick<CreativeTextField, 'fontFamily' | 'bold' | 'alignment'>;

export function artworkTextStyle(field: ArtworkTextFormat) {
  const fontFamily = field.fontFamily === 'amiri'
    ? field.bold ? 'Amiri-Bold' : 'Amiri-Regular'
    : field.bold ? 'Tajawal-Bold' : 'Tajawal-Regular';
  return { fontFamily, textAlign: field.alignment ?? 'center', writingDirection: 'rtl', includeFontPadding: false } as const;
}

interface Props {
  text: string;
  fontSize: number;
  color: string;
  shortSide: number;
  field: ArtworkTextFormat;
  preview?: SharedValue<CreativeTextStyle | null>;
}

export function ArtworkCanvasText({ text, fontSize, color, shortSide, field, preview }: Props) {
  const live = useAnimatedStyle(() => {
    const change = preview?.get();
    const size = shortSide * (change?.fontSize ?? fontSize) / 100;
    return { color: change?.color ?? color, fontSize: size, lineHeight: size * 1.2 };
  });
  return (
    <Animated.Text allowFontScaling={false}
      style={[artworkTextStyle(field), live]}>
      {text}
    </Animated.Text>
  );
}
