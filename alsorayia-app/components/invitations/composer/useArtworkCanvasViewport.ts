import { useCallback, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, type ScrollView, useWindowDimensions } from 'react-native';

export function useArtworkCanvasViewport(dimensions: { width: number; height: number } | undefined, editingFieldCenter?: number) {
  const window = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const [space, setSpace] = useState<{ width: number; height: number }>();
  const [fixedHeight, setFixedHeight] = useState<number>();
  const availableHeight = space?.height ?? window.height * 0.55;
  const ratio = dimensions ? dimensions.width / dimensions.height : undefined;
  const width = Math.max(1, Math.min(540, space?.width ?? window.width - 32,
    ratio ? (fixedHeight ?? availableHeight) * ratio : Infinity));
  const height = ratio ? width / ratio : 150;
  const scrollEnabled = fixedHeight !== undefined && height > availableHeight;
  const releaseScale = useCallback(() => setFixedHeight(undefined), []);

  const revealPosition = useCallback((centerPercent: number, animated: boolean) => {
    if (!scrollEnabled) return;
    const y = Math.max(0, Math.min(height - availableHeight, centerPercent * height / 100 - availableHeight / 2));
    scrollRef.current?.scrollTo({ y, animated });
  }, [scrollEnabled, height, availableHeight]);

  useEffect(() => {
    if (editingFieldCenter !== undefined) revealPosition(editingFieldCenter, false);
  }, [editingFieldCenter, revealPosition]);

  const onLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    const { width, height } = nativeEvent.layout;
    setSpace((previous) => previous?.width === width && previous.height === height ? previous : { width, height });
  };

  return {
    width, height, scrollRef, scrollEnabled, onLayout, revealPosition,
    holdScale: () => setFixedHeight((previous) => previous ?? height),
    releaseScale,
  };
}
