import { InvitationPreviewModal } from '@/components/invitations/composer/InvitationPreviewModal';
import { DesignSection } from '@/components/invitations/composer/DesignSection';
import { ImageViewerModal } from '@/components/ui/zoomable-image';
import { Colors } from '@/constants/theme';
import { api, apiUpload } from '@/lib/api/alsorayiaClient';
import { previewInvitation, resolveCreativeArtworkUrl, sendInvitation } from '@/lib/api/invitations';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Modal } from 'react-native';

jest.mock('axios', () => ({ isAxiosError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, right: 0, left: 0 }),
}));
jest.mock('@/lib/api/alsorayiaClient', () => ({
  api: { defaults: { baseURL: 'http://192.168.43.249:8000/api' } },
  apiUpload: jest.fn(),
  WEB_BASE_URL: 'https://alsorayia.com',
}));
jest.mock('@/components/themed-text', () => ({ ThemedText: jest.requireActual('react-native').Text }));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});

const props = {
  visible: true,
  onClose: jest.fn(),
  colors: Colors.light,
  muted: '#475569',
  cardBg: '#FFF',
  previewCard: 'https://alsorayia.com/storage/notifications/cards/preview.jpg',
  previewCreative: { id: 1, image_url: 'https://alsorayia.com/storage/creative-templates/wedding.jpg' },
  previewBg: null,
  attachedImage: null,
  previewText: 'معاينة دعوة زفاف',
  fontFamily: 'Amiri-Regular',
};

test('loads generated artwork from the active backend and falls back if loading fails', () => {
  render(<InvitationPreviewModal {...props} />);
  const image = () => screen.getByLabelText('صورة معاينة الدعوة');

  expect(image().props.source.uri).toBe('http://192.168.43.249:8000/storage/notifications/cards/preview.jpg');
  fireEvent(image(), 'error');
  expect(image().props.source.uri).toBe('http://192.168.43.249:8000/storage/creative-templates/wedding.jpg');
  expect(screen.getByText('تعذّر تحميل الصورة الناتجة. هذه صورة القالب الأصلي.')).toBeOnTheScreen();

  fireEvent(image(), 'error');
  expect(screen.queryByLabelText('صورة معاينة الدعوة')).toBeNull();
  expect(screen.getByText('تعذّر تحميل صورة المعاينة.')).toBeOnTheScreen();
});

test('sends saved layer references and new image files with the personal invitation draft', async () => {
  const image = { uri: 'file:///logo.png', mimeType: 'image/png', fileName: 'logo.png' };
  const personal = {
    revision: 'r'.repeat(64), fields: [],
    overlays: [
      { image: { uri: 'http://localhost/storage/saved.png' }, source: 0, x: 10, y: 20, size: 30 },
      { image, x: 40, y: 50, size: 60 },
    ],
  };
  const request = jest.mocked(apiUpload);
  request.mockResolvedValueOnce({ success: true, data: { preview: 'دعوة' } });
  request.mockResolvedValueOnce({ success: true, data: { notification: { id: 1 } } });
  const forms = new WeakMap<FormData, Map<string, unknown>>();
  const append = jest.spyOn(FormData.prototype, 'append').mockImplementation(function (this: FormData, key, value) {
    const entries = forms.get(this) ?? new Map();
    entries.set(key, value);
    forms.set(this, entries);
  });
  try {
    const input = { creative_id: 3, personal_design: personal, template_key: 'wedding' };
    await previewInvitation(input);
    await sendInvitation({ ...input, channels: ['push'], recipient_type: 'persons', person_ids: [12] });
    const calls = request.mock.calls.slice(-2);
    expect(calls.map(([endpoint]) => endpoint)).toEqual(['/v1/invitations/preview', '/v1/invitations/send']);
    for (const [endpoint, form] of calls) {
      const entries = forms.get(form);
      expect(entries?.get('personal_revision')).toBe(personal.revision);
      expect(entries?.get('personal_fields')).toBe('[]');
      expect(entries?.get('image_overlays[0][source]')).toBe('0');
      expect(entries?.get('image_overlays[0][image]')).toBeUndefined();
      expect(entries?.get('image_overlays[1][image]')).toMatchObject({ uri: image.uri });
      if (endpoint.endsWith('/send')) {
        expect(entries?.get('channels[0]')).toBe('push');
        expect(entries?.get('person_ids[0]')).toBe('12');
      }
    }
  } finally {
    append.mockRestore();
  }
});

test('requests generated artwork through the active testing tunnel', () => {
  api.defaults.baseURL = 'https://test.ngrok-free.app/api';
  try {
    render(<InvitationPreviewModal {...props} />);
    expect(screen.getByLabelText('صورة معاينة الدعوة')).toHaveProp('source', {
      uri: 'https://test.ngrok-free.app/storage/notifications/cards/preview.jpg',
      headers: { 'ngrok-skip-browser-warning': 'true' },
    });
    expect(resolveCreativeArtworkUrl('https://alsorayia.com/storage/photos/member.jpg'))
      .toBe('https://alsorayia.com/storage/photos/member.jpg');
  } finally {
    api.defaults.baseURL = 'http://192.168.43.249:8000/api';
  }
});

test('uses the loaded aspect ratio to size a wide card', () => {
  render(<InvitationPreviewModal {...props} />);
  const image = screen.getByLabelText('صورة معاينة الدعوة');
  fireEvent(image, 'layout', { nativeEvent: { layout: { width: 300 } } });
  fireEvent(image, 'load', { source: { width: 900, height: 300 } });
  expect(image).toHaveStyle({ height: 100 });
});

test('opens a gesture-only image viewer and closes it before the message preview', () => {
  const onClose = jest.fn();
  render(<InvitationPreviewModal {...props} onClose={onClose} />);
  fireEvent(screen.getByLabelText('صورة معاينة الدعوة'), 'load', { source: { width: 600, height: 900 } });
  fireEvent.press(screen.getByRole('button', { name: 'تكبير معاينة الدعوة' }));
  const viewer = screen.UNSAFE_getByType(ImageViewerModal);
  expect(viewer.props.showZoomControls).toBe(false);
  expect(viewer.props.images[0].uri).toBe('http://192.168.43.249:8000/storage/notifications/cards/preview.jpg');
  fireEvent(screen.UNSAFE_getByType(Modal), 'requestClose');
  expect(screen.UNSAFE_queryByType(ImageViewerModal)).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByText(props.previewText)).toBeOnTheScreen();
});

test('shows loading placeholders inside the sheet while preserving its close action', () => {
  const onClose = jest.fn();
  const { rerender } = render(<InvitationPreviewModal {...props} loading onClose={onClose} />);
  expect(screen.getByLabelText('جارٍ تجهيز معاينة الرسالة').props.accessibilityState).toEqual({ busy: true });
  expect(screen.queryByText(props.previewText)).toBeNull();
  expect(screen.queryByLabelText('صورة معاينة الدعوة')).toBeNull();
  expect(screen.UNSAFE_getByType(Modal).props.animationType).toBe('slide');
  fireEvent.press(screen.getByRole('button', { name: 'إغلاق المعاينة' }));
  expect(onClose).toHaveBeenCalledTimes(1);

  rerender(<InvitationPreviewModal {...props} loading={false} onClose={onClose} />);
  expect(screen.queryByLabelText('جارٍ تجهيز معاينة الرسالة')).toBeNull();
  expect(screen.getByText(props.previewText)).toHaveStyle({ writingDirection: 'rtl', textAlign: 'auto', fontFamily: props.fontFamily });
});

test('replaces the image placeholder after loading the original or fallback image', () => {
  render(<InvitationPreviewModal {...props} />);
  expect(screen.getByLabelText('جارٍ تحميل صورة الدعوة')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'تكبير معاينة الدعوة' })).toBeNull();
  fireEvent(screen.getByLabelText('صورة معاينة الدعوة'), 'error');
  expect(screen.getByLabelText('جارٍ تحميل صورة الدعوة')).toBeOnTheScreen();
  fireEvent(screen.getByLabelText('صورة معاينة الدعوة'), 'load', { source: { width: 600, height: 900 } });
  expect(screen.queryByLabelText('جارٍ تحميل صورة الدعوة')).toBeNull();
  expect(screen.getByRole('button', { name: 'تكبير معاينة الدعوة' })).toBeOnTheScreen();
});

test('attached images open in the same gesture-only viewer', () => {
  render(<DesignSection
    colors={Colors.light} isDark={false} cardBg="#FFF" border="#DDD" muted="#888"
    title="دعوة" body="نص الدعوة" fontFamily="Amiri-Regular" selectedCreative={null}
    attachedImage={{ uri: 'file:///attachment.jpg' }} onOpenCreative={jest.fn()} onClearCreative={jest.fn()}
    onPickAttachment={jest.fn()} onRemoveAttachment={jest.fn()}
  />);
  fireEvent.press(screen.getByRole('button', { name: 'تكبير الصورة المرفقة' }));
  const viewer = screen.UNSAFE_getByType(ImageViewerModal);
  expect(viewer.props.showZoomControls).toBe(false);
  expect(viewer.props.images).toEqual([{ uri: 'file:///attachment.jpg', title: 'الصورة المرفقة' }]);
});
