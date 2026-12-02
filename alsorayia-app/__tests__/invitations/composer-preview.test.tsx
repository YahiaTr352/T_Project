import { InvitationComposer } from '@/components/invitations/InvitationComposer';
import { Colors } from '@/constants/theme';
import { fetchCreativeEditor, fetchCreatives, previewInvitation, previewPersonalCreative, sendInvitation, sendInvitationWithMedia } from '@/lib/api/invitations';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

jest.mock('axios', () => ({ isAxiosError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@expo/vector-icons/MaterialIcons', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: jest.requireActual('react-native').View,
  SafeAreaView: jest.requireActual('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/components/themed-text', () => ({ ThemedText: jest.requireActual('react-native').Text }));
jest.mock('@/components/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/components/ui/DatePickerField', () => ({ DatePickerField: () => null }));
jest.mock('@/components/ui/AlertModal', () => ({ CustomAlert: { alert: jest.fn() } }));
jest.mock('@/components/auth/CountryPickerModal', () => ({ CountryPickerModal: () => null }));
jest.mock('@/components/invitations/RecipientPickerModal', () => ({ RecipientPickerModal: () => null }));
jest.mock('expo-image', () => ({ Image: jest.requireActual('react-native').View }));
jest.mock('@/lib/api/alsorayiaClient', () => ({
  api: { defaults: { baseURL: 'http://127.0.0.1:8000/api' } },
  WEB_BASE_URL: 'http://127.0.0.1:8000',
}));
jest.mock('@/lib/api/invitations', () => ({
  ...jest.requireActual('@/lib/api/invitations'),
  fetchCreatives: jest.fn(async () => ({ success: true, data: { templates: [] } })),
  fetchCreativeEditor: jest.fn(),
  previewInvitation: jest.fn(),
  previewPersonalCreative: jest.fn(),
  sendInvitation: jest.fn(),
  sendInvitationWithMedia: jest.fn(),
}));

test('opens a layered template in the personal editor and includes its draft in invitation preview', async () => {
  const template = {
    id: 3, name: 'قالب بطبقات', invitation_type: 'wedding', layer_editor_available: true,
    image_url: '/storage/creative-templates/card.png',
  };
  jest.mocked(fetchCreatives).mockResolvedValueOnce({ success: true, data: { templates: [template] } });
  jest.mocked(fetchCreatives).mockResolvedValueOnce({ success: true, data: { templates: [template] } });
  jest.mocked(fetchCreativeEditor).mockResolvedValueOnce({
    success: true,
    data: {
      revision: 'layer-revision', source: '/storage/creative-templates/base.png', fields: {},
      images: [{ source: 0, url: '/storage/creative-templates/layers/logo.png', position: { x: 40, y: 50, size: 30 } }],
    },
  });
  jest.mocked(previewPersonalCreative).mockResolvedValueOnce({ success: true, data: { design: 'data:image/png;base64,draft' } });
  jest.mocked(previewInvitation).mockResolvedValueOnce({ success: true, data: { preview: 'دعوتي الخاصة' } });
  render(<InvitationComposer templates={[{ key: 'wedding', name: 'زفاف', title: 'دعوة زفاف', body: 'دعوتي' }]}
    templatesLoading={false} groups={[]} colors={Colors.light} isDark={false} />);
  await act(async () => {});
  fireEvent.press(screen.getByText('زفاف'));
  fireEvent.press(screen.getByText('قوالب الصور'));
  fireEvent.press(await screen.findByRole('button', { name: template.name }));
  fireEvent.press(screen.getByText('تأكيد الاختيار'));
  fireEvent.press(screen.getByRole('button', { name: 'تعديل القالب' }));
  expect(await screen.findByLabelText('الصورة المضافة 1')).toBeOnTheScreen();
  fireEvent(screen.getByLabelText('صورة التصميم الأصلية'), 'load', { source: { width: 800, height: 400 } });
  fireEvent.press(screen.getByRole('button', { name: 'تطبيق التعديلات' }));
  await screen.findByRole('button', { name: 'مراجعة تعديلات القالب' });
  expect(fetchCreativeEditor).toHaveBeenCalledWith(3);
  fireEvent.press(screen.getByText('معاينة'));
  await waitFor(() => expect(previewInvitation).toHaveBeenLastCalledWith(expect.objectContaining({
    creative_id: 3,
    personal_design: expect.objectContaining({
      revision: 'layer-revision', fields: [], overlays: [expect.objectContaining({ source: 0, x: 40, size: 30 })],
    }),
  })));
});

test.each([false, true])('preview opens with placeholders and handles completion after dismissal: %s', async (dismiss) => {
  let finish!: (value: Awaited<ReturnType<typeof previewInvitation>>) => void;
  jest.mocked(previewInvitation).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  render(<InvitationComposer templates={[]} templatesLoading={false} groups={[]} colors={Colors.light} isDark={false} />);
  await act(async () => {});
  expect(fetchCreatives).toHaveBeenCalled();
  fireEvent.press(screen.getByRole('tab', { name: 'خارج العائلة' }));
  fireEvent.changeText(screen.getByLabelText('نص الرسالة'), 'دعوة تجريبية');
  fireEvent.press(screen.getByText('معاينة'));
  expect(screen.getByLabelText('جارٍ تجهيز معاينة الرسالة')).toBeOnTheScreen();

  if (dismiss) fireEvent.press(screen.getByRole('button', { name: 'إغلاق المعاينة' }));
  await act(async () => finish({ success: true, data: { preview: 'نص المعاينة النهائي' } }));
  expect(screen.queryByLabelText('جارٍ تجهيز معاينة الرسالة')).toBeNull();
  if (dismiss) {
    expect(screen.queryByText('نص المعاينة النهائي')).toBeNull();
    expect(screen.queryByText('معاينة الرسالة')).toBeNull();
  } else {
    expect(screen.getByText('نص المعاينة النهائي')).toBeOnTheScreen();
  }
  expect(sendInvitation).not.toHaveBeenCalled();
  expect(sendInvitationWithMedia).not.toHaveBeenCalled();
});
