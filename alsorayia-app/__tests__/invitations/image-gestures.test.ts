import { useZoomPan } from '@/components/ui/zoomable-image';
import { act, renderHook } from '@testing-library/react-native';
import { PanResponder, type GestureResponderEvent, type PanResponderCallbacks, type PanResponderGestureState } from 'react-native';

jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));

let gestures: PanResponderCallbacks;
const movement = { dx: 0, dy: 0 } as PanResponderGestureState;
const touch = (...points: number[]) => ({
  nativeEvent: { touches: points.map((pageX) => ({ pageX, pageY: 100 })) },
}) as GestureResponderEvent;

beforeEach(() => {
  jest.spyOn(PanResponder, 'create').mockImplementation((config) => {
    gestures = config;
    return { panHandlers: {} };
  });
});

afterEach(() => jest.restoreAllMocks());

test('spreading fingers zooms in and bringing them together zooms out', () => {
  const { result } = renderHook(() => useZoomPan(300, 500, undefined, true));
  expect(gestures.onStartShouldSetPanResponderCapture?.(touch(100, 200), movement)).toBe(true);

  act(() => gestures.onPanResponderGrant?.(touch(100, 200), movement));
  act(() => gestures.onPanResponderMove?.(touch(50, 250), movement));
  expect(result.current.scale).toBe(2);
  act(() => gestures.onPanResponderMove?.(touch(75, 225), movement));
  expect(result.current.scale).toBe(1.5);
  act(() => gestures.onPanResponderMove?.(touch(100, 200), movement));
  expect(result.current.scale).toBe(1);
});

test('adding a second finger switches from dragging to zooming', () => {
  const { result } = renderHook(() => useZoomPan(300, 500, undefined, true));
  act(() => result.current.applyScale(2));
  act(() => gestures.onPanResponderGrant?.(touch(100), movement));
  act(() => gestures.onPanResponderMove?.(touch(120), movement));
  expect(result.current.tx).toBe(20);

  act(() => gestures.onPanResponderStart?.(touch(120, 220), movement));
  act(() => gestures.onPanResponderMove?.(touch(95, 245), movement));
  expect(result.current.scale).toBe(3);
  expect(result.current.tx).toBe(20);

  act(() => gestures.onPanResponderEnd?.(touch(95), movement));
  act(() => gestures.onPanResponderMove?.(touch(105), movement));
  expect(result.current.tx).toBe(30);
  expect(result.current.scale).toBe(3);

  act(() => gestures.onPanResponderStart?.(touch(105, 205), movement));
  act(() => gestures.onPanResponderMove?.(touch(130, 180), movement));
  expect(result.current.scale).toBe(1.5);
});

test('a touch-count change detected during movement also starts a pinch', () => {
  const { result } = renderHook(() => useZoomPan(300, 500, undefined, true));
  act(() => gestures.onPanResponderGrant?.(touch(100), movement));
  act(() => gestures.onPanResponderMove?.(touch(100, 200), movement));
  act(() => gestures.onPanResponderMove?.(touch(50, 250), movement));
  expect(result.current.scale).toBe(2);
});

test('rapid finger changes use the latest zoom and respect its bounds', () => {
  const { result } = renderHook(() => useZoomPan(300, 500, undefined, true));
  act(() => {
    gestures.onPanResponderGrant?.(touch(100, 200), movement);
    gestures.onPanResponderMove?.(touch(50, 250), movement);
    gestures.onPanResponderEnd?.(touch(50), movement);
    gestures.onPanResponderStart?.(touch(50, 150), movement);
    gestures.onPanResponderMove?.(touch(75, 125), movement);
  });
  expect(result.current.scale).toBe(1);
  act(() => gestures.onPanResponderMove?.(touch(99, 101), movement));
  expect(result.current.scale).toBe(1);
  act(() => gestures.onPanResponderMove?.(touch(-150, 350), movement));
  expect(result.current.scale).toBe(4);
});

test('other image viewers keep their default gesture behavior', () => {
  renderHook(() => useZoomPan(300, 500));
  expect(gestures.onStartShouldSetPanResponder?.(touch(100, 200), movement)).toBe(false);
  expect(gestures.onMoveShouldSetPanResponderCapture?.(touch(100, 200), movement)).toBe(false);
});
