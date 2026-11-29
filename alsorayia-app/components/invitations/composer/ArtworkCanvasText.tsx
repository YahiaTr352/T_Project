import type { CreativeTextField, CreativeTextStyle } from '@/lib/api/invitations';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, TextInput } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';

export function useArtworkStylePreview(active: boolean) {
  const preview = useSharedValue<CreativeTextStyle | null>(null);
  useEffect(() => {
    if (!active) preview.set(null);
  }, [active, preview]);
  return preview;
}

export type ArtworkTextFormat = Pick<CreativeTextField, 'fontFamily' | 'bold' | 'alignment'>;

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

export function ArtworkCanvasInput({ field, text, fontSize, color, accent, label = 'النص', editable, onChangeText }: {
  field: ArtworkTextFormat;
  text: string;
  fontSize: number;
  color: string;
  accent: string;
  label?: string;
  editable?: boolean;
  onChangeText: (text: string) => void;
}) {
  const [contentHeight, setContentHeight] = useState(0);
  const lineHeight = fontSize * 1.2;
  return (
    <TextInput
      autoFocus allowFontScaling={false} multiline maxLength={255} editable={editable}
      accessibilityLabel={label} value={text} onChangeText={onChangeText}
      placeholder="النص" placeholderTextColor={color}
      cursorColor={accent} selectionColor={accent} selectionHandleColor={accent} underlineColorAndroid="transparent"
      onContentSizeChange={Platform.OS === 'android' ? undefined : ({ nativeEvent }) => {
        setContentHeight(Math.ceil(nativeEvent.contentSize.height));
      }}
      style={[styles.input, artworkTextStyle(field), { fontSize, lineHeight, color,
        height: Platform.OS === 'android' ? '100%' : Math.max(lineHeight, contentHeight),
      }]}
    />
  );
}

const styles = StyleSheet.create({
  input: { width: '100%', maxHeight: '100%', padding: 0, textAlignVertical: 'center' },
});
