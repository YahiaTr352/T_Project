import { getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

type Props = {
  pixels: number;
  maximum: number;
  palette: ReturnType<typeof getInvitationPalette>;
  disabled?: boolean;
  onChange: (pixels: number) => void;
  onPreview: (pixels: number) => void;
  onSlidingChange?: (sliding: boolean) => void;
};

export function ArtworkFontSizeControl({ pixels, maximum, palette, disabled, onChange, onPreview, onSlidingChange }: Props) {
  const [draft, setDraft] = useState<string>();
  const trackWidth = useRef(0);
  const [slidingPixels, setSlidingPixels] = useState<number>();
  const gesturePosition = useRef<number | null>(null);
  const previewFrame = useRef<number | null>(null);
  const liveProgress = useSharedValue<number | null>(null);
  const displayPixels = slidingPixels ?? pixels;
  const progress = Math.sqrt((Math.max(1, Math.min(pixels, maximum)) - 1) / Math.max(1, maximum - 1));
  const fillStyle = useAnimatedStyle(() => ({ width: `${(liveProgress.get() ?? progress) * 100}%` as const }));
  const thumbStyle = useAnimatedStyle(() => ({ left: `${(liveProgress.get() ?? progress) * 100}%` as const }));
  useEffect(() => {
    if (slidingPixels === undefined) liveProgress.set(null);
  }, [liveProgress, slidingPixels]);
  useEffect(() => () => {
    if (previewFrame.current != null) cancelAnimationFrame(previewFrame.current);
  }, []);
  const setSize = (value: number) => {
    setDraft(undefined);
    onChange(Math.max(1, Math.min(value, maximum)));
  };
  const rememberPosition = (event?: GestureResponderEvent) => {
    const x = event?.nativeEvent?.locationX;
    if (trackWidth.current > 0 && x != null && Number.isFinite(x)) {
      gesturePosition.current = Math.max(0, Math.min(1, x / trackWidth.current));
    }
  };
  const pixelsAt = (position: number) => position ** 2 * (maximum - 1) + 1;
  const showPreview = () => {
    const position = gesturePosition.current;
    if (position == null) return;
    const size = pixelsAt(position);
    liveProgress.set(position);
    onPreview(size);
    setSlidingPixels(Math.round(size));
  };
  const moveSlider = (event: GestureResponderEvent) => {
    rememberPosition(event);
    if (previewFrame.current != null) return;
    previewFrame.current = requestAnimationFrame(() => {
      previewFrame.current = null;
      showPreview();
    });
  };
  const finishSliding = () => {
    if (previewFrame.current != null) {
      cancelAnimationFrame(previewFrame.current);
      previewFrame.current = null;
    }
    if (gesturePosition.current != null) setSize(Math.round(pixelsAt(gesturePosition.current)));
    gesturePosition.current = null;
    setSlidingPixels(undefined);
    onSlidingChange?.(false);
  };
  const stepButton = (step: -1 | 1) => (
    <Pressable accessibilityRole="button" accessibilityLabel={step === 1 ? 'تكبير حجم الخط' : 'تصغير حجم الخط'}
      disabled={disabled || pixels + step < 1 || pixels + step > maximum}
      onPress={() => setSize(pixels + step)}
      style={[styles.button, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}>
      <ThemedText style={[styles.symbol, { color: palette.text }]}>{step === 1 ? '+' : '−'}</ThemedText>
    </Pressable>
  );

  return (
    <View style={styles.controls}>
      <View style={styles.row}>
        {stepButton(-1)}
        <View style={styles.sizeEntry}>
          {stepButton(1)}
          <TextInput
            accessibilityLabel="حجم الخط بالبكسل"
            keyboardType="number-pad"
            editable={!disabled}
            value={draft ?? String(Math.round(displayPixels))}
            onChangeText={(value) => {
              const digits = value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
              if (!/^\d{0,5}$/.test(digits)) return;
              setDraft(digits);
              const number = Number(digits);
              if (number >= 1 && number <= maximum) onChange(number);
            }}
            onBlur={() => setDraft(undefined)}
            style={[styles.input, { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}
          />
        </View>
      </View>
      {draft && (Number(draft) < 1 || Number(draft) > maximum) ? (
        <ThemedText style={{ color: palette.dangerText }}>أدخل حجمًا بين 1 و{maximum} بكسل.</ThemedText>
      ) : null}
      <View
        testID="creative-font-size-slider"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="تغيير حجم الخط"
        accessibilityState={{ disabled: Boolean(disabled) }}
        accessibilityValue={{ min: 1, now: Math.round(displayPixels), max: maximum }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => {
          if (!disabled) setSize(pixels + (nativeEvent.actionName === 'increment' ? 1 : -1));
        }}
        onLayout={({ nativeEvent }) => { trackWidth.current = nativeEvent.layout.width; }}
        onStartShouldSetResponder={() => !disabled}
        onResponderGrant={(event) => {
          setDraft(undefined);
          onSlidingChange?.(true);
          rememberPosition(event);
          showPreview();
        }}
        onResponderMove={moveSlider}
        onResponderRelease={(event) => { rememberPosition(event); finishSliding(); }}
        onResponderTerminate={finishSliding}
        onResponderTerminationRequest={() => false}
        style={styles.slider}>
        <View pointerEvents="none" style={[styles.track, { backgroundColor: palette.border }]}>
          <Animated.View style={[styles.progress, { backgroundColor: palette.primary }, fillStyle]} />
          <Animated.View style={[styles.thumb, { backgroundColor: palette.primary, borderColor: palette.surface }, thumbStyle]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { gap: 6 },
  row: { direction: 'ltr', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sizeEntry: { direction: 'ltr', flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { width: 44, height: 44, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  symbol: { fontFamily: 'Tajawal-Bold', fontSize: 22, textAlign: 'center' },
  input: { minWidth: 78, height: 44, paddingHorizontal: 10, borderWidth: 1, borderRadius: 12, textAlign: 'center', writingDirection: 'ltr', fontFamily: 'Tajawal-Medium' },
  slider: { minHeight: 36, justifyContent: 'center', direction: 'ltr' },
  track: { height: 5, borderRadius: 3, marginHorizontal: 5 },
  progress: { height: 5, borderRadius: 3 },
  thumb: { position: 'absolute', top: -7, width: 19, height: 19, borderRadius: 10, borderWidth: 2, transform: [{ translateX: -9 }] },
});
