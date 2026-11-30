import { getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ThemedText } from '@/components/themed-text';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

type Props = {
  pixels: number;
  minimum?: number;
  maximum: number;
  palette: ReturnType<typeof getInvitationPalette>;
  disabled?: boolean;
  onChange: (pixels: number) => void;
  onPreview: (pixels: number) => void;
  onSlidingChange?: (sliding: boolean) => void;
};

export function ArtworkFontSizeControl({ pixels, minimum = 1, maximum, palette, disabled, onChange, onPreview, onSlidingChange }: Props) {
  const [draft, setDraft] = useState<string>();
  const trackWidth = useRef(0);
  const [slidingPixels, setSlidingPixels] = useState<number>();
  const gesture = useRef<{ touchId: string; startX: number; startProgress: number; progress: number; width: number } | null>(null);
  const previewFrame = useRef<number | null>(null);
  const lastReadout = useRef(0);
  const measuredWidth = useSharedValue(0);
  const liveProgress = useSharedValue<number | null>(null);
  const displayPixels = slidingPixels ?? pixels;
  const progress = Math.sqrt((Math.max(minimum, Math.min(pixels, maximum)) - minimum) / Math.max(1, maximum - minimum));
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: liveProgress.get() ?? progress }] }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - (liveProgress.get() ?? progress)) * measuredWidth.get() - 9 }],
  }));
  useEffect(() => {
    if (slidingPixels === undefined) liveProgress.set(null);
  }, [liveProgress, slidingPixels]);
  useEffect(() => () => {
    if (previewFrame.current != null) cancelAnimationFrame(previewFrame.current);
    if (gesture.current != null) onSlidingChange?.(false);
  }, [onSlidingChange]);
  const setSize = (value: number) => {
    setDraft(undefined);
    onChange(Math.max(minimum, Math.min(value, maximum)));
  };
  const pixelsAt = (position: number) => position ** 2 * (maximum - minimum) + minimum;
  const showPreview = (timestamp: number) => {
    const current = gesture.current;
    if (!current) return;
    const size = pixelsAt(current.progress);
    liveProgress.set(current.progress);
    onPreview(size);
    if (timestamp - lastReadout.current >= 50) {
      lastReadout.current = timestamp;
      setSlidingPixels(Math.round(size));
    }
  };
  const startSliding = ({ nativeEvent }: GestureResponderEvent) => {
    const width = trackWidth.current;
    const { pageX, locationX } = nativeEvent;
    if (width <= 0 || !Number.isFinite(pageX) || !Number.isFinite(locationX)) return;
    const startProgress = Math.abs(locationX - (1 - progress) * width) <= 12
      ? progress : Math.max(0, Math.min(1, 1 - locationX / width));
    gesture.current = { touchId: nativeEvent.identifier, startX: pageX, startProgress, progress: startProgress, width };
    lastReadout.current = -Infinity;
    setDraft(undefined);
    onSlidingChange?.(true);
    showPreview(performance.now());
  };
  const moveSlider = ({ nativeEvent }: GestureResponderEvent) => {
    const current = gesture.current;
    if (!current) return;
    const touch = nativeEvent.identifier === current.touchId
      ? nativeEvent : nativeEvent.touches?.find((item) => item.identifier === current.touchId);
    const x = touch?.pageX;
    if (x == null || !Number.isFinite(x)) return;
    current.progress = Math.max(0, Math.min(1, current.startProgress - (x - current.startX) / current.width));
    if (previewFrame.current != null) return;
    previewFrame.current = requestAnimationFrame((timestamp) => {
      previewFrame.current = null;
      showPreview(timestamp);
    });
  };
  const finishSliding = () => {
    if (previewFrame.current != null) {
      cancelAnimationFrame(previewFrame.current);
      previewFrame.current = null;
    }
    if (!gesture.current) return;
    setSize(Math.round(pixelsAt(gesture.current.progress)));
    gesture.current = null;
    setSlidingPixels(undefined);
    onSlidingChange?.(false);
  };
  const stepButton = (step: -1 | 1) => (
    <Pressable accessibilityRole="button" accessibilityLabel={step === 1 ? 'تكبير حجم الخط' : 'تصغير حجم الخط'}
      disabled={disabled || pixels + step < minimum || pixels + step > maximum}
      onPress={() => setSize(pixels + step)}
      style={[styles.button, { borderColor: palette.border, backgroundColor: palette.surfaceAlt }]}>
      <ThemedText style={[styles.symbol, { color: palette.text }]}>{step === 1 ? '+' : '−'}</ThemedText>
    </Pressable>
  );

  return (
    <View style={styles.controls}>
      <View style={styles.row}>
        <View style={styles.sizeEntry}>
          {stepButton(1)}
          <TextInput
            accessibilityLabel="حجم الخط بالبكسل"
            keyboardType="number-pad"
            editable={!disabled}
            value={draft ?? String(Math.round(displayPixels))}
            onChangeText={(value) => {
              const digits = value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));
              const number = Number(digits);
              if (!/^\d{0,5}$/.test(digits) || (digits && number === 0)) return;
              setDraft(digits);
              if (number >= minimum && number <= maximum) onChange(number);
            }}
            onBlur={() => setDraft(undefined)}
            style={[styles.input, { color: palette.text, backgroundColor: palette.surfaceAlt, borderColor: palette.border }]}
          />
          {stepButton(-1)}
        </View>
        <View
          testID="creative-font-size-slider"
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="تغيير حجم الخط"
          accessibilityState={{ disabled: Boolean(disabled) }}
          accessibilityValue={{ min: minimum, now: Math.round(displayPixels), max: maximum }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (!disabled) setSize(pixels + (nativeEvent.actionName === 'increment' ? 1 : -1));
          }}
          onLayout={({ nativeEvent }) => {
            trackWidth.current = nativeEvent.layout.width;
            measuredWidth.set(nativeEvent.layout.width);
          }}
          onStartShouldSetResponder={() => !disabled}
          onResponderGrant={startSliding}
          onResponderMove={moveSlider}
          onResponderRelease={finishSliding}
          onResponderTerminate={finishSliding}
          onResponderTerminationRequest={() => false}
          style={styles.slider}>
          <View pointerEvents="none" style={[styles.track, { backgroundColor: palette.border }]}>
            <Animated.View style={[styles.progress, { backgroundColor: palette.primary }, fillStyle]} />
            <Animated.View style={[styles.thumb, { backgroundColor: palette.primary, borderColor: palette.surface }, thumbStyle]} />
          </View>
        </View>
      </View>
      {draft && (Number(draft) < minimum || Number(draft) > maximum) ? (
        <ThemedText style={{ color: palette.dangerText }}>أدخل حجمًا بين {minimum} و{maximum} بكسل.</ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { gap: 6 },
  row: { direction: 'ltr', flexDirection: 'row', alignItems: 'center', gap: 12 },
  sizeEntry: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  button: { width: 44, height: 44, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  symbol: { fontFamily: 'Tajawal-Bold', fontSize: 22, textAlign: 'center' },
  input: { width: 60, height: 44, paddingHorizontal: 4, borderWidth: 1, borderRadius: 12, textAlign: 'center', writingDirection: 'ltr', fontFamily: 'Tajawal-Medium' },
  slider: { flex: 1, minHeight: 44, justifyContent: 'center' },
  track: { height: 5, borderRadius: 3 },
  progress: { height: 5, borderRadius: 3, transformOrigin: 'right center' },
  thumb: { position: 'absolute', left: 0, top: -7, width: 19, height: 19, borderRadius: 10, borderWidth: 2 },
});
