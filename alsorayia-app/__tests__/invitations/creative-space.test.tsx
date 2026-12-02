import { CreativeSpace } from '@/components/invitations/CreativeSpace';
import { getInvitationPalette } from '@/components/invitations/invitationTheme';
import { ArtworkFontSizeControl } from '@/components/invitations/composer/ArtworkFontSizeControl';
import { growArtworkField } from '@/components/invitations/composer/artworkFieldSize';
import { CreativePickerModal } from '@/components/invitations/composer/CreativePickerModal';
import { CreativeUploadEditor } from '@/components/invitations/composer/CreativeUploadEditor';
import { PreparedArtworkEditor } from '@/components/invitations/composer/PreparedArtworkEditor';
import { InvitationTabBar } from '@/components/invitations/InvitationTabBar';
import { Colors } from '@/constants/theme';
import { fetchMyCreatives, previewCreativeUpload, uploadCreative } from '@/lib/api/invitations';
import { ImageViewerModal } from '@/components/ui/zoomable-image';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { ActivityIndicator, DeviceEventEmitter, FlatList, I18nManager, Modal, StyleSheet } from 'react-native';

jest.mock('axios', () => ({ isAxiosError: jest.fn() }));
jest.mock('expo-router', () => ({
  useFocusEffect: (callback: () => void) => jest.requireActual('react').useEffect(callback, [callback]),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: jest.requireActual('react-native').View,
  SafeAreaView: jest.requireActual('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-image', () => ({
  Image: (props: object) => jest.requireActual('react').createElement(jest.requireActual('react-native').View, {
    ...props, testID: 'creative-test-image',
  }),
}));
jest.mock('@/components/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/components/themed-text', () => ({ ThemedText: jest.requireActual('react-native').Text }));
jest.mock('@/components/ui/AlertModal', () => ({ CustomAlert: { alert: jest.fn() } }));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///design.png' }] })),
}));
jest.mock('@/lib/api/alsorayiaClient', () => ({
  api: { defaults: { baseURL: 'https://backend.test/api' } },
  apiUpload: jest.fn(),
  WEB_BASE_URL: 'https://alsorayia.com',
}));
jest.mock('@/lib/api/invitations', () => ({
  ...jest.requireActual('@/lib/api/invitations'),
  fetchMyCreatives: jest.fn(async () => ({ success: true, data: { templates: [] } })),
  previewCreativeUpload: jest.fn(),
  uploadCreative: jest.fn(async () => ({ success: true })),
}));

const types = {
  templates: [{ key: 'wedding', name: 'زفاف', title: 'دعوة زفاف', body: '' }],
  loading: false,
  error: null,
  identityRequired: false,
  profileIncomplete: false,
  underageBlocked: false,
  blocked: false,
  reload: jest.fn(),
};

test('requires explicit consent before submitting the selected artwork and invitation type', async () => {
  render(<CreativeSpace active types={types} />);
  expect(screen.queryByRole('button', { name: 'صورة ثابتة' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'قالب قابل للتخصيص' })).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'زفاف' }));
  fireEvent.press(screen.getByRole('button', { name: 'اختيار صورة التصميم' }));
  await screen.findByRole('button', { name: 'تغيير صورة التصميم' });

  const submitButton = () => screen.getByRole('button', { name: 'إرسال للمراجعة' });
  expect(submitButton()).toBeDisabled();
  expect(uploadCreative).not.toHaveBeenCalled();
  fireEvent.press(screen.getByRole('checkbox'));
  expect(screen.queryByRole('header', { name: 'محرّر المتغيّرات' })).toBeNull();
  expect(submitButton()).toBeEnabled();
  fireEvent.press(submitButton());

  await waitFor(() => expect(uploadCreative).toHaveBeenCalledWith(
    { uri: 'file:///design.png' },
    { name: '', invitationType: 'wedding', publicationConsent: true },
  ));
  expect(await screen.findByText('تم إرسال التصميم إلى الإدارة للمراجعة.')).toBeOnTheScreen();
});

test('previews variable edits immediately and prepares the final design when saving', async () => {
  const proof = 'a'.repeat(64);
  const design = 'data:image/png;base64,design';
  jest.mocked(previewCreativeUpload).mockResolvedValueOnce({ success: true, data: { design, proof } });
  render(<CreativeSpace active types={types} />);
  const button = () => screen.getByRole('button', { name: 'فتح محرّر المتغيّرات' });
  expect(button()).toBeDisabled();
  fireEvent.press(screen.getByRole('button', { name: 'زفاف' }));
  fireEvent.press(screen.getByRole('button', { name: 'اختيار صورة التصميم' }));
  await screen.findByRole('button', { name: 'تغيير صورة التصميم' });
  expect(screen.getByTestId('creative-test-image')).toHaveProp('source', { uri: 'file:///design.png' });
  expect(screen.queryByRole('header', { name: 'محرّر المتغيّرات' })).toBeNull();
  fireEvent.press(button());
  expect(screen.queryByRole('header', { name: 'محرّر المتغيّرات' })).toBeNull();
  expect(screen.getByTestId('artwork-editor-dock')).toBeOnTheScreen();
  expect(screen.getByRole('tab', { name: 'حجم الخط' })).toBeDisabled();
  fireEvent(screen.getByLabelText('صورة التصميم الأصلية'), 'load', { source: { width: 800, height: 600 } });
  const stage = screen.getByTestId('creative-upload-stage');
  const { width, height } = StyleSheet.flatten(stage.props.style);
  const toolbar = within(screen.getByTestId('artwork-editor-toolbar'));
  expect(toolbar.getByRole('tab', { name: 'حجم الخط' })).toBeOnTheScreen();
  expect(screen.queryByTestId('creative-editor-popup')).toBeNull();
  fireEvent.press(toolbar.getByRole('button', { name: 'إضافة' }));
  const popup = screen.getByTestId('creative-editor-popup');
  expect(popup).toHaveStyle({ position: 'absolute' });
  expect(within(popup).getByRole('button', { name: 'إضافة صورة' })).toBeEnabled();
  fireEvent.press(within(popup).getByRole('button', { name: 'إضافة حقل' }));
  expect(screen.queryByTestId('creative-editor-popup')).toBeNull();
  const selectedField = () => screen.getByTestId('creative-upload-field-1');
  expect(selectedField()).toHaveStyle({ left: '32%', top: '44%', width: '36%', height: '12%' });
  expect(selectedField()).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }));
  expect(screen.getByTestId('creative-upload-resize-1')).toBeOnTheScreen();
  expect(screen.queryByLabelText('النص')).toBeNull();
  fireEvent(selectedField(), 'responderGrant', { nativeEvent: { pageX: 100, pageY: 160 } });
  fireEvent(selectedField(), 'responderRelease');
  const fieldText = () => within(selectedField()).getByLabelText('النص');
  expect(screen.getAllByLabelText('النص')).toHaveLength(1);
  expect(screen.queryByTestId('artwork-editor-dock')).toBeNull();
  expect(screen.queryByLabelText('اسم الحقل')).toBeNull();
  expect(fieldText()).toHaveProp('autoFocus', true);
  expect(screen.queryByLabelText('حجم الخط بالبكسل')).toBeNull();
  const tool = (name: string) => screen.getByRole('tab', { name });
  const save = () => screen.getByRole('button', { name: 'حفظ المتغيّرات' });
  expect(save()).toBeEnabled();
  fireEvent.press(save());
  expect(screen.getByText('اكتب النص داخل الحقل المحدد قبل الحفظ.')).toBeOnTheScreen();
  expect(previewCreativeUpload).not.toHaveBeenCalled();
  expect(fieldText()).toHaveStyle({ writingDirection: 'rtl' });
  fireEvent.changeText(fieldText(), 'أحمد');
  expect(fieldText()).toHaveDisplayValue('أحمد');
  fireEvent.press(screen.getByTestId('creative-upload-background'));
  expect(screen.getByText('أحمد')).toBeOnTheScreen();
  fireEvent.press(tool('حجم الخط'));
  expect(tool('حجم الخط')).toHaveProp('accessibilityState', expect.objectContaining({ selected: true }));
  expect(screen.queryByLabelText('النص')).toBeNull();
  const size = () => screen.getByLabelText('حجم الخط بالبكسل');
  expect(screen.queryByText('حجم الخط بالبكسل')).toBeNull();
  const originalSize = Number(size().props.value);
  fireEvent.press(screen.getByRole('button', { name: 'تكبير حجم الخط' }));
  expect(size()).toHaveDisplayValue(String(originalSize + 1));
  expect(screen.getByText('+')).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: 'تصغير حجم الخط' }));
  expect(size()).toHaveDisplayValue(String(originalSize));
  expect(screen.getByText('−')).toBeOnTheScreen();
  const widthBeforeEnlarging = parseFloat(StyleSheet.flatten(screen.getByTestId('creative-upload-field-1').props.style).width);
  fireEvent.changeText(size(), String(originalSize * 2));
  const enlargedWidth = parseFloat(StyleSheet.flatten(screen.getByTestId('creative-upload-field-1').props.style).width);
  expect(enlargedWidth).toBeGreaterThan(widthBeforeEnlarging);
  expect(screen.queryByLabelText('نص بديل للمعاينة')).toBeNull();
  expect(screen.queryByLabelText('استبدال الكتابة المطبوعة داخل هذا الحقل')).toBeNull();
  expect(screen.queryByText('اسم الحقل')).toBeNull();
  fireEvent.changeText(size(), '٣');
  expect(size()).toHaveDisplayValue('3');
  fireEvent.press(screen.getByRole('button', { name: 'إغلاق لوحة الأداة' }));
  expect(screen.queryByLabelText('حجم الخط بالبكسل')).toBeNull();
  expect(screen.getByRole('button', { name: 'تغيير الموضع' })).toBeOnTheScreen();
  const field = screen.getByTestId('creative-upload-field-1');
  fireEvent(field, 'responderGrant', { nativeEvent: { pageX: 30, pageY: 30 } });
  fireEvent(field, 'responderMove', { nativeEvent: { pageX: 30 + width * .1, pageY: 30 + height * .05 } });
  fireEvent(field, 'responderRelease');
  const handle = screen.getByTestId('creative-upload-resize-1');
  fireEvent(handle, 'responderGrant', { nativeEvent: { pageX: 90, pageY: 90 } });
  fireEvent(handle, 'responderMove', { nativeEvent: { pageX: 90 + width * .07, pageY: 90 + height * .04 } });
  fireEvent(handle, 'responderRelease');
  expect(selectedField()).toHaveStyle({ left: '42%', top: '49%', width: '43%', height: '16%' });
  fireEvent.press(tool('نوع الخط'));
  fireEvent.press(screen.getByRole('button', { name: 'أميري' }));
  fireEvent.press(tool('لون الخط'));
  expect(screen.getByRole('button', { name: 'فيروزي' })).toBeOnTheScreen();
  const colorButton = screen.getByRole('button', { name: 'لون مخصّص' });
  expect(colorButton).toHaveAccessibilityValue({ text: '#ffffff' });
  expect(screen.queryByLabelText('رمز لون الخط')).toBeNull();
  fireEvent.press(colorButton);
  const hue = screen.getByTestId('creative-color-hue');
  const plane = screen.getByTestId('creative-color-plane');
  fireEvent(hue, 'layout', { nativeEvent: { layout: { width: 120 } } });
  fireEvent(plane, 'layout', { nativeEvent: { layout: { width: 220 } } });
  fireEvent(hue, 'responderGrant', { nativeEvent: { locationX: 40 } });
  fireEvent(hue, 'responderRelease');
  fireEvent(plane, 'responderGrant', { nativeEvent: { locationX: 220, locationY: 74 } });
  fireEvent(plane, 'responderRelease');
  expect(screen.getByRole('button', { name: 'لون مخصّص' })).toHaveAccessibilityValue({ text: '#008000' });
  expect(screen.getByText('أحمد')).toHaveStyle({ color: '#008000' });
  fireEvent.press(tool('حجم الخط'));
  fireEvent.changeText(size(), '4');
  expect(previewCreativeUpload).not.toHaveBeenCalled();
  fireEvent.press(save());
  await screen.findByText('الحقول المحفوظة (1)');
  const fields = jest.mocked(previewCreativeUpload).mock.lastCall![1];
  expect(fields).toEqual([{
    id: 1, label: 'حقل 1', text: 'أحمد', x: expect.closeTo(34.8333), y: expect.closeTo(46.3333),
    width: expect.closeTo(57.3333), height: expect.closeTo(21.3333), fontFamily: 'amiri', fontSize: expect.closeTo(4 / 6),
    color: '#008000', bold: false, alignment: 'center',
  }]);
  expect(screen.getByText('الحقول المحفوظة (1)')).toBeOnTheScreen();
  fireEvent.press(button());
  fireEvent(screen.getByLabelText('صورة التصميم الأصلية'), 'load', { source: { width: 800, height: 600 } });
  fireEvent(selectedField(), 'accessibilityTap');
  fireEvent.press(tool('تحرير النص'));
  expect(fieldText()).toHaveDisplayValue('أحمد');
  fireEvent.press(screen.getByRole('button', { name: 'إلغاء' }));
  fireEvent.press(screen.getByRole('checkbox'));
  fireEvent.press(screen.getByRole('button', { name: 'إرسال للمراجعة' }));
  await waitFor(() => expect(uploadCreative).toHaveBeenLastCalledWith(
    { uri: 'file:///design.png' },
    { name: '', invitationType: 'wedding', publicationConsent: true, prepared: { fields, proof } },
  ));
  expect(await screen.findByText('تم إرسال التصميم إلى الإدارة للمراجعة.')).toBeOnTheScreen();
});

test('replaces the selected image in place and removes only the selected image, without listing the images', async () => {
  const onApply = jest.fn();
  const renderPreview = jest.fn(async () => ({ design: 'data:image/png;base64,overlay', proof: 'overlay-proof' }));
  render(<CreativeUploadEditor imageUri="file:///base.png" colors={Colors.light} onClose={jest.fn()}
    onApply={onApply} renderPreview={renderPreview} />);
  fireEvent(screen.getByLabelText('صورة التصميم الأصلية'), 'load', { source: { width: 800, height: 400 } });
  fireEvent(screen.getByTestId('creative-upload-viewport'), 'layout', { nativeEvent: { layout: { width: 400, height: 200 } } });
  expect(screen.queryByRole('button', { name: 'استبدال الصورة' })).toBeNull();
  const addImage = () => {
    fireEvent.press(screen.getByRole('button', { name: 'إضافة' }));
    fireEvent.press(screen.getByRole('button', { name: 'إضافة صورة' }));
  };
  addImage();
  expect(await screen.findByLabelText('الصورة المضافة 1')).toBeOnTheScreen();
  addImage();
  expect(await screen.findByLabelText('الصورة المضافة 2')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'صورة 1' })).toBeNull();
  const move = screen.getByTestId('creative-upload-overlay-move-1');
  fireEvent(move, 'responderGrant', { nativeEvent: { pageX: 195, pageY: 100 } });
  fireEvent(move, 'responderMove', { nativeEvent: { pageX: 215, pageY: 110 } });
  expect(screen.getByRole('button', { name: 'حفظ التصميم' })).toBeDisabled();
  fireEvent(move, 'responderRelease');
  const resize = screen.getByTestId('creative-upload-overlay-resize-1');
  fireEvent(resize, 'responderGrant', { nativeEvent: { pageX: 250, pageY: 140 } });
  fireEvent(resize, 'responderMove', { nativeEvent: { pageX: 280, pageY: 170 } });
  fireEvent(resize, 'responderRelease');
  const replacement = { uri: 'file:///replacement.jpg', width: 800, height: 400, mimeType: 'image/jpeg' };
  jest.mocked(launchImageLibraryAsync).mockResolvedValueOnce({ canceled: false, assets: [replacement] });
  fireEvent.press(screen.getByRole('button', { name: 'استبدال الصورة' }));
  await waitFor(() => expect(screen.getByLabelText('الصورة المضافة 1')).toHaveProp('source', { uri: replacement.uri }));
  addImage();
  expect(await screen.findByLabelText('الصورة المضافة 3')).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: 'إزالة الصورة المحددة' }));
  expect(screen.queryByLabelText('الصورة المضافة 3')).toBeNull();
  expect(screen.queryByRole('button', { name: 'إزالة الصورة المحددة' })).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'حفظ التصميم' }));
  const image = { uri: 'file:///design.png' };
  const overlays = [
    { id: 1, image: replacement, x: expect.closeTo(190 / 310 * 100), y: expect.closeTo(80 / 110 * 100), size: 45 },
    { id: 2, image, x: 55, y: 55, size: 30 },
  ];
  await waitFor(() => expect(onApply).toHaveBeenCalledWith({
    design: 'data:image/png;base64,overlay', proof: 'overlay-proof', fields: [], overlays,
  }));
  expect(renderPreview).toHaveBeenCalledWith([], overlays);
});

test('marks saved text and images and selects a saved image in the personal editor', async () => {
  const renderPreview = jest.fn(async () => ({ design: 'data:image/png;base64,personal', proof: 'revision' }));
  const onApply = jest.fn();
  const field = {
    id: 1, label: 'الاسم', text: 'أحمد', x: 0, y: 0, width: 30, height: 10,
    fontSize: 4, fontFamily: 'tajawal' as const, color: '#ffffff', bold: false, alignment: 'center' as const,
  };
  const overlay = { id: 1, source: 0, image: { uri: 'https://backend.test/storage/creative-templates/layers/logo.png' },
    x: 50, y: 50, size: 30 };
  render(<CreativeUploadEditor personal imageUri="https://backend.test/storage/creative-templates/base.png" colors={Colors.light}
    onClose={jest.fn()} onApply={onApply} renderPreview={renderPreview} initial={{ fields: [field], overlays: [overlay] }} />);
  fireEvent(screen.getByLabelText('صورة التصميم الأصلية'), 'load', { source: { width: 800, height: 400 } });
  fireEvent(screen.getByTestId('creative-upload-viewport'), 'layout', { nativeEvent: { layout: { width: 400, height: 200 } } });
  expect(screen.getByText('حقول الكتابة')).toBeOnTheScreen();
  expect(screen.getByText('الصور المضافة')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'استبدال الصورة' })).toBeNull();
  const dock = () => within(screen.getByTestId('artwork-editor-toolbar'));
  const elements = () => dock().getByRole('button', { name: 'المتغيّرات والصور المضافة' });
  expect(elements()).toHaveProp('accessibilityState', { expanded: false, disabled: false });
  expect(screen.queryByRole('button', { name: 'صورة 1' })).toBeNull();
  fireEvent.press(dock().getByRole('button', { name: 'إضافة' }));
  fireEvent.press(elements());
  expect(screen.queryByRole('button', { name: 'إضافة صورة' })).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'الاسم' }));
  expect(screen.getByTestId('creative-upload-field-1')).toHaveProp('accessibilityState', { selected: true });
  fireEvent.press(elements());
  fireEvent.press(screen.getByRole('button', { name: 'صورة 1' }));
  expect(screen.getByTestId('creative-upload-field-1')).toHaveProp('accessibilityState', { selected: false });
  expect(screen.getByTestId('creative-upload-overlay-resize-1')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'استبدال الصورة' })).toBeEnabled();
  expect(elements()).toHaveProp('accessibilityState', { expanded: false, disabled: false });
  const move = screen.getByTestId('creative-upload-overlay-move-1');
  fireEvent(move, 'responderGrant', { nativeEvent: { pageX: 195, pageY: 100 } });
  fireEvent(move, 'responderMove', { nativeEvent: { pageX: 215, pageY: 110 } });
  fireEvent(move, 'responderRelease');
  expect(screen.getByRole('button', { name: 'استبدال الصورة' })).toBeEnabled();
  expect(screen.getByTestId('creative-upload-overlay-resize-1')).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: 'تطبيق التعديلات' }));
  await waitFor(() => expect(onApply).toHaveBeenCalled());
  expect(renderPreview).toHaveBeenCalledWith([field], [{
    ...overlay, x: expect.closeTo(190 / 340 * 100), y: expect.closeTo(80 / 140 * 100),
  }]);
});

test('keeps the artwork at the same scale when the keyboard takes space from the inline editor', () => {
  render(<CreativeUploadEditor imageUri="file:///design.png" colors={Colors.light} onClose={jest.fn()}
    onApply={jest.fn()} renderPreview={jest.fn()}
    initial={{ design: '', proof: 'proof', fields: [{
      id: 1, label: 'اسم المدعو', text: 'أحمد', x: 25, y: 76, width: 40, height: 10,
      fontSize: 5, fontFamily: 'tajawal', color: '#ffffff', bold: false, alignment: 'center',
    }, {
      id: 2, label: 'المكان', text: 'القاعة', x: 30, y: 20, width: 40, height: 10,
      fontSize: 5, fontFamily: 'tajawal', color: '#ffffff', bold: false, alignment: 'center',
    }] }} />);
  const viewport = screen.getByTestId('creative-upload-viewport');
  const image = () => screen.getByLabelText('صورة التصميم الأصلية');
  const stage = () => screen.getByTestId('creative-upload-stage');
  const layout = (height: number) => fireEvent(viewport, 'layout', { nativeEvent: { layout: { width: 360, height } } });
  fireEvent(image(), 'load', { source: { width: 400, height: 800 } });
  layout(420);
  const originalSource = image().props.source;
  const field = screen.getByTestId('creative-upload-field-1');
  expect(screen.queryByRole('button', { name: 'حذف الحقل' })).toBeNull();
  fireEvent(field, 'responderGrant', { nativeEvent: { pageX: 80, pageY: 340 } });
  fireEvent(field, 'responderRelease');
  expect(screen.getByRole('button', { name: 'حذف الحقل' })).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('tab', { name: 'تحرير النص' }));
  layout(190);
  expect(stage()).toHaveStyle({ width: 210, height: 420 });
  expect(screen.queryByTestId('artwork-editor-dock')).toBeNull();
  expect(screen.getByTestId('creative-upload-viewport')).toHaveProp('scrollEnabled', true);
  const input = within(field).getByLabelText('النص');
  fireEvent.changeText(input, 'أحمد محمد');
  expect(input).toHaveDisplayValue('أحمد محمد');
  expect(image().props.source).toBe(originalSource);
  layout(420);
  act(() => { DeviceEventEmitter.emit('keyboardDidHide'); });
  expect(screen.queryByLabelText('النص')).toBeNull();
  expect(screen.getByText('أحمد محمد')).toBeOnTheScreen();
  expect(screen.getByTestId('artwork-editor-dock')).toBeOnTheScreen();
  const place = screen.getByTestId('creative-upload-field-2');
  expect(screen.queryByRole('button', { name: 'المكان' })).toBeNull();
  fireEvent(place, 'accessibilityTap');
  fireEvent.press(screen.getByRole('tab', { name: 'تحرير النص' }));
  expect(within(place).getByLabelText('النص')).toHaveDisplayValue('القاعة');
  expect(screen.queryByTestId('artwork-editor-dock')).toBeNull();
  fireEvent.press(screen.getByTestId('creative-upload-background'));
  fireEvent.press(screen.getByRole('button', { name: 'حذف الحقل' }));
  expect(screen.queryByTestId('creative-upload-field-2')).toBeNull();
  expect(screen.getByTestId('creative-upload-field-1')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'حذف الحقل' })).toBeNull();
});

test('shows the fullscreen template grid and preserves selection, preview, and close actions', () => {
  const onSelect = jest.fn();
  const onClose = jest.fn();
  const onConfirm = jest.fn();
  const previewUrl = 'http://example.test/storage/notifications/cards/overlay-preview.jpg';
  const creatives = [
    { id: 2, name: 'بطاقة قابلة للتحرير', design_mode: 'overlay' as const, image_url: 'http://example.test/overlay.png', preview_image_url: previewUrl },
    { id: 3, name: 'قالب سابق' },
  ];
  const props = { visible: true, onClose, invitationTypeName: 'دعوة مناسبة', loading: false, creatives, onSelect, onConfirm };
  const { rerender, unmount } = render(<CreativePickerModal {...props} tempCreativeId={null} />);
  expect(screen.UNSAFE_getByType(Modal).props.presentationStyle).toBe('fullScreen');
  expect(screen.UNSAFE_getByType(FlatList).props.numColumns).toBe(2);
  expect(screen.getByRole('header', { name: 'قوالب الصور' })).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'متابعة بدون قالب' })).toBeEnabled();
  expect(screen.queryByRole('button', { name: 'قالب قابل للتخصيص' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'صورة ثابتة' })).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'بطاقة قابلة للتحرير' }));
  expect(onSelect).toHaveBeenCalledWith(2);
  expect(screen.getByText('قالب سابق')).toBeOnTheScreen();
  expect(screen.getByTestId('creative-test-image')).toHaveProp('source', { uri: previewUrl });
  fireEvent.press(screen.getByRole('button', { name: 'تكبير بطاقة قابلة للتحرير' }));
  expect(screen.UNSAFE_getByType(ImageViewerModal).props.images).toEqual([{ uri: previewUrl, title: 'بطاقة قابلة للتحرير' }]);
  expect(screen.UNSAFE_getByType(ImageViewerModal).props.showZoomControls).toBe(false);
  expect(onSelect).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText('إغلاق'));
  expect(screen.getByRole('button', { name: 'بطاقة قابلة للتحرير' })).toBeOnTheScreen();
  fireEvent(screen.getByTestId('creative-test-image'), 'error');
  expect(screen.getByTestId('creative-test-image')).toHaveProp('source', { uri: 'http://example.test/overlay.png' });

  rerender(<CreativePickerModal {...props} tempCreativeId={2} />);
  expect(screen.getByRole('button', { name: 'بطاقة قابلة للتحرير', selected: true })).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: 'تأكيد الاختيار' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByRole('button', { name: 'إلغاء' }));
  fireEvent.press(screen.getByRole('button', { name: 'إغلاق قوالب الصور' }));
  expect(onClose).toHaveBeenCalledTimes(2);
  unmount();
});

test('uses a text-free placeholder grid and centers the empty template message', () => {
  const props = { visible: true, onClose: jest.fn(), creatives: [], tempCreativeId: null, onSelect: jest.fn(), onConfirm: jest.fn() };
  const { rerender, unmount } = render(<CreativePickerModal {...props} loading />);
  const list = screen.UNSAFE_getByType(FlatList);
  expect(list.props.data).toHaveLength(8);
  expect(list.props.accessibilityState.busy).toBe(true);
  expect(screen.UNSAFE_queryByType(ActivityIndicator)).toBeNull();
  expect(screen.queryByText('قالب صورة')).toBeNull();
  const labels = screen.getAllByText('قالب صورة', { includeHiddenElements: true });
  expect(labels).toHaveLength(8);
  labels.forEach((label) => expect(label).not.toBeVisible());
  expect(screen.getByRole('button', { name: 'متابعة بدون قالب' })).toBeDisabled();

  rerender(<CreativePickerModal {...props} creatives={[{ id: 2, name: 'قالب سابق' }]} loading />);
  expect(screen.UNSAFE_getByType(FlatList).props.data).toHaveLength(8);
  expect(screen.queryByText('قالب سابق')).toBeNull();

  rerender(<CreativePickerModal {...props} loading={false} />);
  expect(screen.getByText('لا توجد قوالب معتمدة لهذا النوع من الدعوات.')).toBeVisible();
  expect(screen.getByTestId('creative-picker-empty')).toHaveStyle({ flex: 1, alignItems: 'center', justifyContent: 'center' });
  expect(screen.getByRole('button', { name: 'متابعة بدون قالب' })).toBeEnabled();
  unmount();
});

test.each([false, true])('keeps the creative form RTL when the device RTL flag is %s', async (deviceRtl) => {
  const rtlFlag = jest.replaceProperty(I18nManager, 'isRTL', deviceRtl);
  try {
    render(<CreativeSpace active types={types} />);
    await screen.findByText('لسا ما أرسلت أي تصميم.');
    expect(screen.getByTestId('creative-space')).toHaveStyle({ direction: 'rtl' });
    expect(screen.getByLabelText('اسم التصميم')).toHaveStyle({ textAlign: 'right', writingDirection: 'rtl' });
    expect(screen.getByRole('checkbox')).toHaveStyle({ flexDirection: 'row' });
    fireEvent.press(screen.getByRole('button', { name: 'اختيار صورة التصميم' }));
    await screen.findByRole('button', { name: 'تغيير صورة التصميم' });
    fireEvent.press(screen.getByRole('button', { name: 'فتح محرّر المتغيّرات' }));
    expect(screen.getByTestId('creative-upload-editor')).toHaveStyle({ direction: 'rtl' });
    expect(screen.getByTestId('creative-upload-editor')).toHaveStyle({ direction: 'rtl' });
    expect(screen.getByTestId('creative-upload-stage')).toHaveStyle({ direction: 'ltr' });
  } finally {
    rtlFlag.restore();
  }
});

test('exposes Creative Space as the fourth invitation tab', () => {
  const onChange = jest.fn();
  const { rerender } = render(<InvitationTabBar active="compose" onChange={onChange} />);
  const creativeTab = screen.getByRole('tab', { name: 'مساحة إبداع' });
  expect(screen.getAllByRole('tab')).toHaveLength(4);
  expect(screen.getAllByRole('tab')[3]).toBe(creativeTab);
  fireEvent.press(creativeTab);
  expect(onChange).toHaveBeenCalledWith('creative');
  rerender(<InvitationTabBar active="creative" onChange={onChange} />);
  expect(screen.getByRole('tab', { name: 'مساحة إبداع', selected: true })).toBeOnTheScreen();
});

test('shows submitted designs without a delete action or a scroll indicator', async () => {
  jest.mocked(fetchMyCreatives).mockResolvedValueOnce({
    success: true,
    data: { templates: [{ id: 1, name: 'بطاقة زفاف', invitation_type: 'wedding', status: 'pending' }] },
  });

  render(<CreativeSpace active types={types} />);

  expect(await screen.findByText('بطاقة زفاف')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'معاينة بطاقة زفاف' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'حذف التصميم' })).toBeNull();
  expect(screen.getByTestId('creative-space')).toHaveProp('showsVerticalScrollIndicator', false);
});

test('opens and closes the larger preview for the selected design', async () => {
  const previewPath = '/storage/notifications/cards/greeting-preview.jpg';
  const previewUrl = `https://backend.test${previewPath}`;
  jest.mocked(fetchMyCreatives).mockResolvedValueOnce({
    success: true,
    data: { templates: [
      { id: 1, name: 'بطاقة زفاف', image_url: 'http://192.168.1.5:8000/storage/creative-templates/wedding.png', status: 'pending' },
      { id: 2, name: 'بطاقة تهنئة', image_url: 'http://192.168.1.5:8000/storage/creative-templates/greeting.png', preview_image_url: previewPath, status: 'approved' },
    ] },
  });
  render(<CreativeSpace active types={types} />);

  fireEvent.press(await screen.findByRole('button', { name: 'معاينة بطاقة تهنئة' }));
  expect(screen.getByLabelText('إغلاق')).toBeOnTheScreen();
  expect(screen.UNSAFE_getByType(ImageViewerModal).props.images).toEqual([{ uri: previewUrl, title: 'بطاقة تهنئة' }]);
  expect(screen.UNSAFE_getByType(ImageViewerModal).props.showZoomControls).toBe(false);
  expect(screen.getAllByText('بطاقة تهنئة')).toHaveLength(2);
  expect(screen.getAllByText('بطاقة زفاف')).toHaveLength(1);
  fireEvent.press(screen.getByLabelText('إغلاق'));
  expect(screen.queryByLabelText('إغلاق')).toBeNull();
  const images = () => screen.getAllByTestId('creative-test-image');
  fireEvent(images().find((image) => image.props.source.uri === previewUrl)!, 'error');
  expect(images().map((image) => image.props.source.uri)).toContain('https://backend.test/storage/creative-templates/greeting.png');
});

test('keeps Apply available after errors and uses the rendered artwork before the preview image loads', async () => {
  const onApply = jest.fn();
  const uri = 'data:image/jpeg;base64,prepared';
  const renderPreview = jest.fn()
    .mockRejectedValueOnce(new Error('النص لا يتّسع في الحقل'))
    .mockResolvedValueOnce(uri);
  render(<PreparedArtworkEditor imageUrl="/storage/creative-templates/card.jpg"
    fields={[{ key: 'creative_text_1', label: 'اسم المدعو', default_text: 'أحمد محمد', x: 20, y: 30, width: 50, height: 12 }]}
    values={{}} colors={Colors.light} background="#fff" border="#ccc"
    onClose={jest.fn()} onApply={onApply} renderPreview={renderPreview} />);

  fireEvent(screen.getByLabelText('صورة القالب'), 'load', { source: { width: 600, height: 400 } });
  const viewport = screen.getByTestId('prepared-artwork-viewport');
  const layout = (height: number) => fireEvent(viewport, 'layout', { nativeEvent: { layout: { width: 360, height } } });
  layout(300);
  expect(screen.queryByRole('header', { name: 'تعديل كتابة القالب' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'إضافة حقل' })).toBeNull();
  const field = screen.getByRole('button', { name: 'اختيار اسم المدعو' });
  expect(field).toHaveStyle({ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 });
  const box = screen.getByTestId('prepared-artwork-field-creative_text_1');
  expect(box).toHaveStyle({ left: '20%', top: '30%' });
  fireEvent.press(field);
  const input = within(box).getByLabelText('اسم المدعو');
  expect(screen.queryByTestId('artwork-editor-dock')).toBeNull();
  layout(120);
  expect(screen.getByTestId('prepared-artwork-stage')).toHaveStyle({ width: 360, height: 240 });
  expect(input).toHaveDisplayValue('أحمد محمد');
  fireEvent.changeText(input, 'اسم أطول من المساحة المحجوزة للحقل');
  expect(await screen.findByText('النص لا يتّسع في الحقل')).toBeOnTheScreen();
  const apply = () => screen.getByRole('button', { name: 'تطبيق التعديلات' });
  expect(apply()).toBeEnabled();

  fireEvent.changeText(input, 'سارة');
  await screen.findByLabelText('معاينة الكتابة المعدّلة');
  expect(renderPreview).toHaveBeenLastCalledWith({ creative_text_1: 'سارة' }, expect.any(AbortSignal), {});
  expect(apply()).toBeEnabled();
  fireEvent.press(apply());
  expect(onApply).toHaveBeenCalledWith({ creative_text_1: 'سارة' }, uri, {});
});

test('applies the current draft by sharing an in-flight render with the preview', async () => {
  jest.useFakeTimers();
  try {
    const onApply = jest.fn();
    const uri = 'data:image/jpeg;base64,fresh';
    let finishRender!: (image: string) => void;
    const renderPreview = jest.fn(() => new Promise<string>((resolve) => { finishRender = resolve; }));
    render(<PreparedArtworkEditor imageUrl="/storage/creative-templates/card.jpg"
      fields={[{ key: 'creative_text_1', label: 'اسم المدعو', default_text: 'أحمد', x: 20, y: 30, width: 50, height: 12 }]}
      values={{}} colors={Colors.light} background="#fff" border="#ccc"
      onClose={jest.fn()} onApply={onApply} renderPreview={renderPreview} />);
    fireEvent(screen.getByLabelText('صورة القالب'), 'load', { source: { width: 600, height: 400 } });
    fireEvent.press(screen.getByRole('button', { name: 'اختيار اسم المدعو' }));
    fireEvent.changeText(screen.getByLabelText('اسم المدعو'), 'سارة');
    await act(async () => { jest.advanceTimersByTime(300); });
    const apply = () => screen.getByRole('button', { name: 'تطبيق التعديلات' });
    expect(apply()).toBeEnabled();
    fireEvent.press(apply());
    expect(apply()).toBeDisabled();
    expect(renderPreview).toHaveBeenCalledTimes(1);
    await act(async () => { finishRender(uri); });
    expect(onApply).toHaveBeenCalledWith({ creative_text_1: 'سارة' }, uri, {});
    expect(renderPreview).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});

test('tracks the original finger position when moving the slider thumb and commits its last position', () => {
  jest.useFakeTimers();
  try {
    const onPreview = jest.fn();
    const onChange = jest.fn();
    render(<ArtworkFontSizeControl pixels={20} maximum={600} palette={getInvitationPalette(false)}
      onPreview={onPreview} onChange={onChange} />);
    const slider = screen.getByTestId('creative-font-size-slider');
    fireEvent(slider, 'layout', { nativeEvent: { layout: { width: 100 } } });
    const initialProgress = Math.sqrt(19 / 599);
    fireEvent(slider, 'responderGrant', { nativeEvent: { locationX: (1 - initialProgress) * 100 + 4, pageX: 250 } });
    expect(onPreview.mock.lastCall?.[0]).toBeCloseTo(20);
    fireEvent(slider, 'responderMove', { nativeEvent: { locationX: 100, pageX: 245 } });
    fireEvent(slider, 'responderMove', { nativeEvent: { locationX: 100, pageX: 242 } });
    expect(onPreview).toHaveBeenCalledTimes(1);
    act(() => jest.advanceTimersByTime(16));
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(onPreview.mock.lastCall?.[0]).toBeCloseTo(1 + (initialProgress + .08) ** 2 * 599);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent(slider, 'responderMove', { nativeEvent: { locationX: 100, pageX: 240 } });
    fireEvent(slider, 'responderRelease', { nativeEvent: { locationX: 100, pageX: 100 } });
    act(() => jest.advanceTimersByTime(16));
    expect(onPreview).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(Math.round(1 + (initialProgress + .1) ** 2 * 599));
  } finally {
    jest.useRealTimers();
  }
});

test('enlarges the writing frame during the gesture and includes the final bounds when saving', async () => {
  const design = 'data:image/png;base64,updated';
  const renderPreview = jest.fn(async () => ({ design, proof: 'new-proof' }));
  const onApply = jest.fn();
  render(<CreativeUploadEditor imageUri="file:///design.png" colors={Colors.light} onClose={jest.fn()}
    onApply={onApply} renderPreview={renderPreview}
    initial={{ design: '', proof: 'old-proof', fields: [{
      id: 1, label: 'اسم المدعو', text: 'أحمد', x: 20, y: 30, width: 20, height: 10,
      fontSize: 5, fontFamily: 'tajawal', color: '#ffffff', bold: false, alignment: 'center',
    }] }} />);
  fireEvent(screen.getByLabelText('صورة التصميم الأصلية'), 'load', { source: { width: 600, height: 400 } });
  fireEvent(screen.getByTestId('creative-upload-field-1'), 'accessibilityTap');
  fireEvent.press(screen.getByRole('tab', { name: 'حجم الخط' }));
  const slider = screen.getByTestId('creative-font-size-slider');
  fireEvent(slider, 'layout', { nativeEvent: { layout: { width: 100 } } });
  fireEvent(slider, 'responderGrant', { nativeEvent: { locationX: 65, pageX: 165 } });
  const frame = StyleSheet.flatten(screen.getByTestId('creative-upload-field-1').props.style);
  expect(parseFloat(frame.width)).toBeGreaterThan(20);
  expect(parseFloat(frame.height)).toBeGreaterThan(10);
  expect(renderPreview).not.toHaveBeenCalled();
  fireEvent(slider, 'responderMove', { nativeEvent: { locationX: 60, pageX: 160 } });
  fireEvent(slider, 'responderRelease');
  fireEvent.press(screen.getByRole('button', { name: 'حفظ المتغيّرات' }));
  const fields = [expect.objectContaining({ x: 0, y: 18.75, width: 65, height: 32.5, fontSize: 16.25 })];
  expect(renderPreview).toHaveBeenCalledWith(fields);
  await waitFor(() => expect(onApply).toHaveBeenCalledWith({ design, proof: 'new-proof', fields }));
});

test('expands a text field around its alignment while respecting the canvas and adjacent fields', () => {
  const box = { x: 60, y: 35, width: 30, height: 20, fontSize: 5, alignment: 'right' } as const;
  const neighbour = { x: 47, y: 32, width: 10, height: 25 };
  const grown = growArtworkField(box, 10, [neighbour]);
  expect(grown.x).toBeGreaterThan(57);
  expect(grown.x + grown.width).toBeLessThanOrEqual(100);
  expect(grown.width).toBeGreaterThan(box.width);
  expect(grown.height).toBe(40);
  expect(growArtworkField(box, 4, [neighbour])).toEqual({ x: 60, y: 35, width: 30, height: 20 });
  const atEdge = growArtworkField({ ...box, x: 85, width: 10, alignment: 'center' }, 12.500025, []);
  expect(Math.round(atEdge.x * 10000) + Math.round(atEdge.width * 10000)).toBe(1000000);
});

test('commits prepared font changes after dragging and keeps a positive minimum when reducing size', async () => {
  jest.useFakeTimers();
  try {
    const renderPreview = jest.fn(async () => 'data:image/jpeg;base64,prepared');
    render(<PreparedArtworkEditor imageUrl="/storage/creative-templates/card.jpg"
      fields={[{ key: 'creative_text_1', label: 'اسم المدعو', default_text: 'أحمد', fontSize: 5,
        x: 20, y: 30, width: 50, height: 22 }]}
      values={{}} colors={Colors.light} background="#fff" border="#ccc"
      onClose={jest.fn()} onApply={jest.fn()} renderPreview={renderPreview} />);
    fireEvent(screen.getByLabelText('صورة القالب'), 'load', { source: { width: 600, height: 400 } });
    fireEvent.press(screen.getByRole('tab', { name: 'حجم الخط' }));
    const slider = screen.getByTestId('creative-font-size-slider');
    fireEvent(slider, 'layout', { nativeEvent: { layout: { width: 100 } } });
    fireEvent(slider, 'responderGrant', { nativeEvent: { locationX: 60, pageX: 160 } });
    await act(async () => { jest.advanceTimersByTime(700); });
    expect(renderPreview).not.toHaveBeenCalled();
    fireEvent(slider, 'responderRelease');
    await act(async () => { jest.advanceTimersByTime(300); });
    expect(renderPreview).toHaveBeenCalledTimes(1);
    expect(renderPreview).toHaveBeenCalledWith({ creative_text_1: 'أحمد' }, expect.any(AbortSignal),
      { creative_text_1: { fontSize: 17.75 } });
    const size = () => screen.getByLabelText('حجم الخط بالبكسل');
    expect(size()).toHaveDisplayValue('71');
    fireEvent(slider, 'responderGrant', { nativeEvent: { locationX: 99, pageX: 199 } });
    fireEvent(slider, 'responderRelease', { nativeEvent: { locationX: 0, pageX: 100 } });
    expect(size()).toHaveDisplayValue('8');
    expect(screen.getByRole('button', { name: 'تصغير حجم الخط' })).toBeDisabled();
    fireEvent.changeText(size(), '0');
    expect(size()).toHaveDisplayValue('8');
    await act(async () => { jest.advanceTimersByTime(300); });
    expect(renderPreview).toHaveBeenLastCalledWith({ creative_text_1: 'أحمد' }, expect.any(AbortSignal),
      { creative_text_1: { fontSize: 2 } });
  } finally {
    jest.useRealTimers();
  }
});
